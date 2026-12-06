import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import seed from '../sample-data/virtual-students.json'
import type { SeedStudent } from '../src/main/db'
import { openDb, insertStudent, getStudent } from '../src/main/db'
import { cutKind, extractCutoffs, getSkipped, refreshCutoffs, updateCutoff } from '../src/agent/cutoffs'
import { checkAiRows, loadParts, organizeCutoffs } from '../src/agent/cutoffsAi'
import type { Provider } from '../src/agent/providers/types'
import { indexFolder } from '../src/agent/indexer'
import { queryCutoffs } from '../src/agent/library'
import { calcPosition } from '../src/core/position'
import { suggestInquiries, missingCourses } from '../src/core/inquiry'
import { addRoadmap, listRoadmap, updateRoadmap } from '../src/main/roadmap'

const students = (seed as { students: SeedStudent[] }).students

describe('입결 뽑기', () => {
  it('md·xlsx·csv 꼴 표에서 50%·70% 열만 컷으로 읽는다', () => {
    const md = '| 대학 | 학과 | 전형 | 50% 컷 | 70% 컷 |\n|---|---|---|---|---|\n| 가대학교 | 가학과 | 종합 | 2.1 | 2.4 |\n|  | 나학과 | 교과 | 1.8 | 12 |'
    const xlsx = '대학 | 모집단위 | 전형 | 모집인원 | 70%컷\n나대학교 | 다학과 | 종합 | 10 | 3.2'
    const csv = '학년도,대학,학과,전형,50%\n2025,다대학교,라학과,교과,"2.5"'
    const avg = '| 대학 | 학과 | 전형 | 최종 등록자 평균 |\n|---|---|---|---|\n| 가대학교 | 가학과 | 정시 | 2.3 |'
    const r = extractCutoffs(
      [
        { page: '1쪽', text: md },
        { page: 'Sheet1', text: xlsx },
        { page: '1쪽', text: csv },
        { page: '2쪽', text: avg }
      ],
      2026
    )
    expect(r.rows).toHaveLength(4)
    expect(r.rows[1]).toMatchObject({ university: '가대학교', department: '나학과', cut50: 1.8, cut70: null }) // 빈 대학 칸은 위 줄을 잇고, 9 넘는 값은 버림
    expect(r.rows[2]).toMatchObject({ university: '나대학교', cut50: null, cut70: 3.2, quota: 10, year: 2026 })
    expect(r.rows[3]).toMatchObject({ year: 2025, cut50: 2.5 })
    expect(r.notes.join(' ')).toContain('컷 열이 없는 표')
  })

  it('열 이름이 달라도 50%·70% 를 뜻하면 읽고, 평균·최저는 컷으로 읽지 않는다', () => {
    expect(cutKind('50%cut')).toBe(50)
    expect(cutKind('최종등록자 50% 컷')).toBe(50)
    expect(cutKind('등록자 중위')).toBe(50)
    expect(cutKind('교과등급 70')).toBe(70)
    expect(cutKind('상위 70%')).toBe(70)
    expect(cutKind('최종등록자 평균')).toBeNull()
    expect(cutKind('최저 50%')).toBeNull()
    expect(cutKind('2025 모집인원')).toBeNull()
    const t = '| 모집단위 | 전형 | 인원 | 등록자 중위 | 70%cut |\n|---|---|---|---|---|\n| 가학과 | 종합 | 10 | 2.31 | 2.6 |'
    const r = extractCutoffs([{ page: '1쪽', text: t }], 2026, '가대학교')
    expect(r.rows).toEqual([expect.objectContaining({ university: '가대학교', department: '가학과', cut50: 2.31, cut70: 2.6, quota: 10, sourceLabel: '50%: 등록자 중위 / 70%: 70%cut' })])
    expect(r.notes.join(' ')).toContain("대학 열이 없어 '가대학교'")
  })

  it('두 줄 머리글과 연도별 열을 합쳐 읽는다', () => {
    const two = '대학\t학과\t전형\t최종등록자\t\n\t\t\t50%\t70%\n가대학교\t가학과\t교과\t1.9\t2.2'
    const years = '| 학과 | 전형 | 2025 | | 2024 | |\n|---|---|---|---|---|---|\n| | | 50% | 70% | 50% | 70% |\n| 나학과 | 종합 | 2.5 | 2.8 | 2.4 | 2.7 |'
    const r = extractCutoffs(
      [
        { page: 'Sheet1', text: two },
        { page: '1쪽', text: '# 다라대학교 수시 입결\n\n' + years }
      ],
      2026 // 연도별 열이 있으면 열의 연도가 앞선다
    )
    expect(r.rows[0]).toMatchObject({ university: '가대학교', cut50: 1.9, cut70: 2.2 })
    expect(r.rows.slice(1).map((x) => [x.university, x.year, x.cut50, x.cut70])).toEqual([
      ['다라대학교', 2025, 2.5, 2.8],
      ['다라대학교', 2024, 2.4, 2.7]
    ])
  })

  it('칸 구분이 없는 PDF 꼴 쪽은 건너뛴 쪽으로 모은다', () => {
    const pdf = '가대학교 2026 수시 결과\n가학과 학생부종합 12 2.10 2.45\n나학과 학생부종합 8 2.30 2.60'
    const r = extractCutoffs([{ page: '3쪽', text: pdf }, { page: '4쪽', text: '안내 문장뿐인 쪽' }], 2026)
    expect(r.rows).toHaveLength(0)
    expect(r.skippedPages).toEqual([{ page: '3쪽', reason: expect.stringContaining('PDF') }])
  })

  it('AI 정리 결과는 원문과 대조해 없는 숫자·학과, 평균 열은 버린다', () => {
    const text = '가대학교 2026 수시 결과\n모집단위 전형 인원 최종등록자 50% 최종등록자 70% 평균\n가학과 학생부종합 12 2.10 2.45 2.2\n나학과 학생부종합 8 2.30 2.60 2.4'
    const base = { year: 2026, university: '가대학교', track: '학생부종합', quota: 12, label50: '최종등록자 50%', label70: '최종등록자 70%' }
    const r = checkAiRows(
      [
        { ...base, department: '가학과', cut50: 2.1, cut70: 2.45 }, // 통과(2.10 = 2.1)
        { ...base, department: '나학과', cut50: 2.3, cut70: 2.7 }, // 70% 값이 원문에 없음 → 70 만 비움
        { ...base, department: '다학과', cut50: 2.3, cut70: null }, // 학과가 원문에 없음 → 버림
        { ...base, department: '나학과', track: '', cut50: 2.4, cut70: null, label50: '평균' }, // 평균 열 → 버림
        { ...base, department: '가학과', university: '없는대학교', cut50: 2.1, cut70: null } // 대학이 원문에 없음 → 버림
      ],
      text,
      2026,
      null
    )
    expect(r.rows.map((x) => [x.department, x.cut50, x.cut70])).toEqual([
      ['가학과', 2.1, 2.45],
      ['나학과', 2.3, null]
    ])
    expect(r.rows[0].sourceLabel).toBe('50%: 최종등록자 50% / 70%: 최종등록자 70%')
    expect(r.dropped).toBe(3)
  })

  it('AI 정리는 가짜 공급자로 돌려도 확인 전·AI 표시로 저장하고, 다시 뽑아도 지우지 않는다', async () => {
    const db = openDb(':memory:')
    const root = resolve('sample-data/reference')
    await indexFolder(db, root, () => {})
    const r1 = await refreshCutoffs(db, root)
    const part = r1.skipped.find((s) => s.file.endsWith('.txt'))!
    expect(part).toBeTruthy()
    const fake: Provider = {
      id: 'fake',
      defaultModel: 'f',
      ping: async () => {},
      run: async (req) => {
        await req.callTool('submit_cutoffs', {
          rows: [{ year: 2026, university: '라마대학교', department: '국어교육과', track: '학생부종합(일반)', quota: 9, cut50: 2.05, cut70: 2.34, label50: '최종등록자 50%', label70: '최종등록자 70%' }]
        })
        return { text: '', turns: 1 }
      }
    }
    const parts = await loadParts(db, root, [part])
    const res = await organizeCutoffs(db, parts, 1, [], fake, 'f')
    expect(res).toMatchObject({ ok: true, added: 1, dropped: 0 })
    const ai = queryCutoffs(db, { department: '국어교육', limit: 10 })
    expect(ai).toEqual([expect.objectContaining({ method: 'ai', verified: false, cut50: 2.05, sourceLabel: '50%: 최종등록자 50% / 70%: 최종등록자 70%' })])
    await refreshCutoffs(db, root)
    expect(queryCutoffs(db, { department: '국어교육', limit: 10 })).toHaveLength(1)
    expect(getSkipped().some((s) => s.docId === part.docId && s.page === part.page)).toBe(false)
  })

  it('자료 폴더에서 뽑고, 확인한 줄은 다시 뽑아도 지키며, 확인 전에는 미확인', async () => {
    const db = openDb(':memory:')
    const root = resolve('sample-data/reference')
    await indexFolder(db, root, () => {})
    const r1 = await refreshCutoffs(db, root)
    expect(r1.added).toBeGreaterThanOrEqual(21)
    // 대학 열 없음·두 줄 머리글·'중위' 예시 자료(자차대학교)도 규칙으로 읽힌다
    expect(queryCutoffs(db, { department: '화학공학', limit: 5 })).toEqual([
      expect.objectContaining({ university: '자차대학교', year: 2025, cut50: 2.62, cut70: 2.91, method: 'rule', sourceLabel: '50%: 최종등록자 교과등급 중위 / 70%: 최종등록자 교과등급 70%cut' })
    ])
    // 칸 구분이 없는 예시(라마대학교 .txt)는 건너뛴 쪽으로 모인다
    expect(r1.skipped.map((s) => s.file.split('/').pop())).toContain('2026_라마대학교_전형결과.txt')
    const rows = queryCutoffs(db, { department: '생명공학', limit: 50 })
    expect(rows).toHaveLength(1)
    expect(calcPosition(2.0, rows[0]).band).toBe('미확인')
    updateCutoff(db, rows[0].id, { verified: true, cut50: 2.2 })
    const r2 = await refreshCutoffs(db, root)
    expect(r2.kept).toBe(1)
    const again = queryCutoffs(db, { department: '생명공학', limit: 50 })
    expect(again).toHaveLength(1)
    expect(again[0]).toMatchObject({ verified: true, cut50: 2.2 })
    expect(calcPosition(1.8, again[0]).band).toBe('안정')
    expect(() => updateCutoff(db, rows[0].id, { cut70: 15 })).toThrow('1~9')
  })
})

describe('탐구 아이디어·로드맵', () => {
  const db = openDb(':memory:')
  const ids = students.map((s) => insertStudent(db, s, true))
  const d = (alias: string, asOf: number) => getStudent(db, ids[students.findIndex((s) => s.alias === alias)], asOf)!

  it('앞으로 들을 과목과 근거 기록으로 세 단계 아이디어를 만든다(생기부 문장 아님)', () => {
    const c = d('학생C', 4)
    const ideas = suggestInquiries(c.records, c.courses, c.student.hopeCareer, 4)
    expect(ideas.length).toBeGreaterThan(0)
    for (const i of ideas) {
      expect(i.termIndex).toBeGreaterThan(4)
      expect(i.steps).toHaveLength(3)
      if (i.start) expect(c.records.some((r) => r.id === i.start!.recordId && r.termIndex <= 4)).toBe(true)
      expect(i.steps.join(' ')).not.toMatch(/함\.$|임\.$/) // 기재 문체(~함)로 쓰지 않는다
    }
    expect(ideas[0].target).toBe('진로') // 관련 과목이 먼저
  })

  it('관련 과목 가운데 이수 계획이 없는 것을 찾는다', () => {
    const h = d('학생H', 6)
    expect(missingCourses(h.courses, h.student.hopeCareer)).toEqual(['독서', '언어와 매체', '화법과 작문'])
  })

  it('로드맵은 학기마다 상한을 지킨다', () => {
    const sid = ids[0]
    for (let k = 0; k < 2; k++) addRoadmap(db, sid, 2, { termIndex: 6, area: '진로', title: `활동 ${k}`, basis: null, linkedRecordIds: [], competency: null })
    expect(() => addRoadmap(db, sid, 2, { termIndex: 6, area: '진로', title: '하나 더', basis: null, linkedRecordIds: [], competency: null })).toThrow('2개')
    const id = addRoadmap(db, sid, 2, { termIndex: 5, area: '동아리', title: '옮길 것', basis: null, linkedRecordIds: [1], competency: '탐구력' })
    expect(() => updateRoadmap(db, sid, 2, id, { termIndex: 6 })).toThrow('옮길 학기')
    updateRoadmap(db, sid, 3, id, { termIndex: 6, status: '진행' })
    expect(listRoadmap(db, sid).find((x) => x.id === id)).toMatchObject({ termIndex: 6, status: '진행', linkedRecordIds: [1] })
  })
})

describe('조사', () => {
  it('받침에 맞춰 로·으로를 붙인다', async () => {
    const { ro } = await import('../src/core/inquiry')
    expect(['수학', '정보', '문학', '물리학Ⅰ', '언어와 매체'].map(ro)).toEqual(['으로', '로', '으로', '로', '로'])
  })
})
