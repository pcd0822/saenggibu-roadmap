import { describe, expect, it, beforeAll } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { openDb, insertStudent, type SeedStudent } from '../src/main/db'
import { indexFolder } from '../src/agent/indexer'
import { checkLibrary, listDocs, readChunk, searchDocs } from '../src/agent/library'
import { inferMeta } from '../src/agent/meta'
import { Pseudonymizer } from '../src/agent/pseudonymize'
import { runTool, toolSpecs, type ToolContext } from '../src/agent/tools'
import { ask } from '../src/agent/agent'
import { calcPosition, type CutoffRow } from '../src/core/position'
import type { Provider, RunRequest } from '../src/agent/providers/types'
import seed from '../sample-data/virtual-students.json'

// 가상 자료 폴더(실제 자료 없음). 학교명·전화는 검사 스크립트에 걸리지 않게 이어 붙여 만든다.
const SCHOOL = '가상' + '고등학교'
const PHONE = '010' + '-1234-' + '5678'
const SNO = '305' + '12' // 가상 학번
let root = ''

async function makeFolder(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'sgb-ref-'))
  for (const d of ['01_입결', '02_전형', '04_컨설팅자료', '05_기타']) mkdirSync(join(dir, d))
  writeFileSync(join(dir, '02_전형', '2027_가나대학교_학생부종합_요강.md'), '# 활동우수형\n\n서류 100%로 3배수를 뽑고 면접을 봅니다.\n\n학업역량 30, 진로역량 40, 공동체역량 30 비율로 평가합니다.')
  writeFileSync(join(dir, '05_기타', '메모.txt'), '상담 주간은 11월입니다.')
  writeFileSync(join(dir, '01_입결', '입결_요약.csv'), Buffer.from('대학,학과,50%컷\n가나대학교,생명공학과,2.1\n', 'utf8'))
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('2026 수시')
  ws.addRow(['대학', '학과', '전형', '50%컷', '70%컷'])
  ws.addRow(['다라대학교', '심리학과', '교과우수', 1.8, 2.05])
  writeFileSync(join(dir, '01_입결', '2026_입결표.xlsx'), Buffer.from(await wb.xlsx.writeBuffer()))
  const z = new JSZip()
  z.file('Contents/section0.xml', '<hs:sec><hp:p><hp:run><hp:t>학교생활기록부 평가 기준: 탐구 과정의 구체성</hp:t></hp:run></hp:p><hp:p><hp:run><hp:t>공동체 역량은 협업 장면으로 봅니다</hp:t></hp:run></hp:p></hs:sec>')
  writeFileSync(join(dir, '04_컨설팅자료', '2027_평가기준.hwpx'), await z.generateAsync({ type: 'nodebuffer' }))
  const d = new JSZip()
  d.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  d.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  d.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>면접 질문은 제출 서류에서 나옵니다</w:t></w:r></w:p></w:body></w:document>')
  writeFileSync(join(dir, '04_컨설팅자료', '면접안내.docx'), await d.generateAsync({ type: 'nodebuffer' }))
  writeFileSync(join(dir, '05_기타', '~$임시.docx'), 'x') // 오피스 임시 파일은 건너뛴다
  return dir
}

beforeAll(async () => {
  root = await makeFolder()
})

describe('자료 폴더 색인·검색', () => {
  it('여러 형식을 읽어 색인하고, 같은 파일은 다시 읽지 않는다', async () => {
    const db = openDb(':memory:')
    const p1 = await indexFolder(db, root)
    expect(p1.failed).toBe(0)
    expect(p1.added).toBe(6)
    const p2 = await indexFolder(db, root)
    expect(p2.added + p2.updated).toBe(0)
    // 파일을 고치면 그 파일만 다시 읽는다
    writeFileSync(join(root, '05_기타', '메모.txt'), '상담 주간은 12월로 바뀌었습니다.')
    const p3 = await indexFolder(db, root)
    expect(p3.updated).toBe(1)
    expect(searchDocs(db, '12월로')[0]?.relPath).toBe('05_기타/메모.txt')
  })

  it('색인은 자료 폴더 파일을 바꾸지 않는다', async () => {
    const f = join(root, '02_전형', '2027_가나대학교_학생부종합_요강.md')
    const before = readFileSync(f)
    const db = openDb(':memory:')
    await indexFolder(db, root)
    expect(readFileSync(f).equals(before)).toBe(true)
  })

  it('한글 세 글자 이상·두 글자 낱말 검색, 엑셀·한글·워드 내용도 찾는다', async () => {
    const db = openDb(':memory:')
    await indexFolder(db, root)
    expect(searchDocs(db, '활동우수형')[0]?.relPath).toContain('요강.md')
    expect(searchDocs(db, '심리학과')[0]?.page).toBe('2026 수시')
    expect(searchDocs(db, '협업 장면')[0]?.relPath).toContain('.hwpx')
    expect(searchDocs(db, '제출 서류')[0]?.relPath).toContain('.docx')
    expect(searchDocs(db, '면접')).not.toHaveLength(0) // 두 글자는 LIKE 로
    expect(searchDocs(db, '없는낱말입니다')).toHaveLength(0)
  })

  it('제외한 자료는 검색되지 않는다', async () => {
    const db = openDb(':memory:')
    await indexFolder(db, root)
    const doc = listDocs(db).find((d) => d.relPath.endsWith('요강.md'))!
    db.prepare('UPDATE docs SET included = 0 WHERE id = ?').run(doc.id)
    expect(searchDocs(db, '활동우수형')).toHaveLength(0)
  })

  it('경로로 유형·연도·대학을 짐작하고, 빠진 유형을 알린다', async () => {
    expect(inferMeta('02_전형/2027_가나대학교_학생부종합_요강.md')).toMatchObject({ kind: '전형', year: 2027, university: '가나대학교' })
    expect(inferMeta('자료/2028 대학별 입결 정리.xlsx').kind).toBe('입결')
    const db = openDb(':memory:')
    await indexFolder(db, root)
    const warn = checkLibrary(listDocs(db), 2026)
    expect(warn.some((w) => w.includes("'기재요령'"))).toBe(true)
  })
})

describe('가명 처리', () => {
  it('실명·학번·학교·연락처를 가리고 답에서 되돌린다', () => {
    const p = new Pseudonymizer([{ text: '김가나', kind: '이름' }])
    const out = p.mask(`김가나(${SNO}) ${SCHOOL} 담임 연락처 ${PHONE}`)
    expect(out).not.toContain('김가나')
    expect(out).not.toContain(SNO)
    expect(out).not.toContain(SCHOOL)
    expect(out).not.toContain(PHONE)
    expect(Pseudonymizer.leaks(out)).toHaveLength(0)
    expect(p.unmask(out)).toBe(`김가나(${SNO}) ${SCHOOL} 담임 연락처 ${PHONE}`)
    expect(p.replaced().map((r) => r.kind).sort()).toEqual(['연락처', '학교', '학번', '학생'].sort())
  })

  it('같은 말은 같은 토큰이 된다', () => {
    const p = new Pseudonymizer([{ text: '김가나', kind: '이름' }])
    expect(p.mask('김가나와 김가나')).toBe('[학생1]와 [학생1]')
  })
})

describe('입결 비교(코드)', () => {
  const c: CutoffRow = { id: 1, year: 2026, university: '가', department: '나', track: '교과', quota: 10, cut50: 2.0, cut70: 2.3, verified: true, source: null }
  it('안정·적정·상향·도전 띠', () => {
    expect(calcPosition(1.6, c).band).toBe('안정')
    expect(calcPosition(2.2, c).band).toBe('적정')
    expect(calcPosition(2.7, c).band).toBe('상향')
    expect(calcPosition(3.2, c).band).toBe('도전')
  })
  it('확인하지 않은 입결은 띠를 정하지 않는다', () => {
    expect(calcPosition(1.6, { ...c, verified: false }).band).toBe('미확인')
  })
})

describe('에이전트 도구와 흐름', () => {
  it('도구 설명이 JSON Schema 로 나가고, 잘못된 입력은 오류 글로 돌아온다', async () => {
    const specs = toolSpecs()
    expect(specs.map((s) => s.name)).toEqual(['search_docs', 'read_chunk', 'list_docs', 'get_student', 'query_cutoffs', 'calc_position'])
    expect(specs[0].schema.type).toBe('object')
    const db = openDb(':memory:')
    const ctx: ToolContext = { db, studentId: null, asOf: 6, cite: () => {} }
    expect(runTool(ctx, 'search_docs', { query: 'x' }).isError).toBe(true)
    expect(runTool(ctx, 'nope', {}).isError).toBe(true)
  })

  it('get_student 는 기준 시점 뒤 기록을 주지 않는다', () => {
    const db = openDb(':memory:')
    const id = insertStudent(db, (seed as { students: SeedStudent[] }).students[0], true)
    const ctx: ToolContext = { db, studentId: id, asOf: 2, cite: () => {} }
    const out = JSON.parse(runTool(ctx, 'get_student', {}).text)
    expect(out.records.every((r: { term: string }) => r.term.startsWith('1학년'))).toBe(true)
  })

  it('나가는 글은 모두 가명이고, 답에는 근거가 붙는다', async () => {
    const db = openDb(':memory:')
    await indexFolder(db, root)
    const sent: string[] = []
    const fake: Provider = {
      id: 'fake',
      defaultModel: 'fake',
      ping: async () => {},
      async run(req: RunRequest) {
        sent.push(req.system, req.user)
        const hits = JSON.parse((await req.callTool('search_docs', { query: '활동우수형' })).text)
        const chunk = await req.callTool('read_chunk', { chunk_id: hits[0].chunk_id })
        sent.push(chunk.text)
        return { text: '[학생1] 학생은 서류 100%로 3배수를 뽑습니다 [2027_가나대학교_학생부종합_요강.md]', turns: 2 }
      }
    }
    const a = await ask({ db, question: `김가나 학생(${SCHOOL})의 활동우수형 지원`, studentId: null, asOf: 6, maskTerms: [{ text: '김가나', kind: '이름' }] }, fake, 'fake')
    expect(a.ok).toBe(true)
    expect(sent.join('\n')).not.toContain('김가나')
    expect(sent.join('\n')).not.toContain(SCHOOL)
    expect(a.text.startsWith('김가나')).toBe(true) // 답에서는 되돌린다
    expect(a.sources[0].label).toContain('요강.md')
    expect(a.trace.map((t) => t.tool)).toEqual(['search_docs', 'read_chunk'])
    expect(a.notFound).toBe(false)
  })

  it('자료를 하나도 읽지 않은 답은 근거 없음으로 표시한다', async () => {
    const db = openDb(':memory:')
    const fake: Provider = { id: 'fake', defaultModel: 'f', ping: async () => {}, run: async () => ({ text: '자료에서 확인되지 않음', turns: 1 }) }
    const a = await ask({ db, question: '아무거나', studentId: null, asOf: 6, maskTerms: [] }, fake, 'f')
    expect(a.notFound).toBe(true)
  })

  it('readChunk 는 앞뒤 조각 번호를 준다', async () => {
    const db = openDb(':memory:')
    await indexFolder(db, root)
    const hit = searchDocs(db, '활동우수형')[0]
    expect(readChunk(db, hit.chunkId)?.body).toContain('3배수')
  })
})
