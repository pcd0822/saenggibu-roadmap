// 입결 표 칸 격자 읽기(tables.ts)와 격자에서 컷 뽑기(cutoffs.ts extractFromLayout)
// 실제 대학 입결 자료의 꼴(병합 머리글, 칸 안 줄바꿈, PDF 쌓인 머리글, 안내 글 속 컷)을 지어낸 이름·값으로 흉내 낸다.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pdfItemsToBlocks, readLayout, splitNumbers, textToBlocks, type PdfItem } from '../src/agent/tables'
import { cutKind, extractFromLayout } from '../src/agent/cutoffs'
import { inferMeta, universityFromName } from '../src/agent/meta'

describe('대학 이름 짐작', () => {
  it('파일 이름의 줄임말을 풀어 쓴다', () => {
    expect(universityFromName('가나대 (수시)입시결과.pdf')).toBe('가나대학교')
    expect(universityFromName('다라교대 전형결과.pdf')).toBe('다라교육대학교')
    expect(universityFromName('마바여대 입시결과(2024_2026학년도).pdf')).toBe('마바여자대학교')
    expect(universityFromName('사아대(제2캠퍼스) 입시결과.pdf')).toBe('사아대학교')
    expect(universityFromName('입결 대조 대장.md')).toBeNull()
    expect(universityFromName('2026학년도 입시결과.pdf')).toBeNull()
  })
  it('붙어 쓴 학년도를 대학 이름에 넣지 않는다', () => {
    expect(inferMeta('입결/2025학년도자차대학교입시결과.pdf').university).toBe('자차대학교')
  })
})

describe('컷 열 이름', () => {
  it('한 칸에 쌓인 머리글의 평균은 또렷한 NN% 컷을 막지 않는다', () => {
    expect(cutKind('최종등록자 평균등급 70% cut')).toBe(70)
    expect(cutKind('석차등급 평균 50%컷')).toBe(50)
    expect(cutKind('평균')).toBeNull()
    expect(cutKind('70% 컷 평균')).toBeNull()
    expect(cutKind('경쟁률')).toBeNull()
  })
})

describe('엑셀 병합 머리글', () => {
  it('병합된 위 칸을 전형으로, 칸 안 줄바꿈을 공백으로 읽는다', async () => {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('입학성적')
    ws.getCell('A1').value = '2026학년도 수시모집 입학성적(70% CUT)'
    ws.mergeCells('A1:I1')
    ws.getCell('A3').value = '구분'
    ws.mergeCells('A3:A4')
    ws.getCell('B3').value = '면접'
    ws.mergeCells('B3:E3')
    ws.getCell('F3').value = '일반고교과 / 스포츠우수자'
    ws.mergeCells('F3:I3')
    const sub = ['경쟁률', '평균\n등급', '70%\nCUT', '충원\n발표']
    sub.forEach((s, i) => {
      ws.getCell(4, 2 + i).value = s
      ws.getCell(4, 6 + i).value = s
    })
    ws.addRow(['가학과', 5.2, 3.1, 3.4, 2, 7.1, 2.9, 3.2, 4])
    ws.addRow(['나학과', 4.0, 4.1, 4.5, 1, '-', '-', '-', '-'])
    ws.addRow(['합계', 4.6, 3.6, 3.9, 3, 7.1, 2.9, 3.2, 4])
    const dir = mkdtempSync(join(tmpdir(), 'sgb-xlsx-'))
    const f = join(dir, '입시결과.xlsx')
    writeFileSync(f, Buffer.from(await wb.xlsx.writeBuffer()))

    const pages = await readLayout(f)
    const { rows, notes } = extractFromLayout(pages, 2026, '가나대학교', '입시결과.xlsx')
    expect(rows).toHaveLength(3)
    expect(rows.find((r) => r.department === '가학과' && r.track === '면접')).toMatchObject({ cut70: 3.4, cut50: null, university: '가나대학교' })
    expect(rows.find((r) => r.department === '가학과' && r.track === '일반고교과 / 스포츠우수자')?.cut70).toBe(3.2)
    expect(rows.find((r) => r.department === '나학과')?.track).toBe('면접')
    expect(rows.some((r) => r.department === '합계')).toBe(false)
    expect(rows[0].sourceLabel).toContain('70% CUT')
    expect(notes.join(' ')).toContain('대학 열이 없어')
  })
  it('대학을 알 수 없으면 건너뛰고 자료 관리 표를 안내한다', async () => {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('결과')
    ws.addRow(['모집단위', '50% 컷', '70% 컷'])
    ws.addRow(['가학과', 2.1, 2.4])
    ws.addRow(['나학과', 3.1, 3.4])
    const dir = mkdtempSync(join(tmpdir(), 'sgb-xlsx-'))
    const f = join(dir, '결과.xlsx')
    writeFileSync(f, Buffer.from(await wb.xlsx.writeBuffer()))
    const r = extractFromLayout(await readLayout(f), 2026, null, '결과.xlsx')
    expect(r.rows).toHaveLength(0)
    expect(r.skippedPages[0]?.reason).toContain('자료 관리 표')
  })
})

/** 줄(y)마다 [x, 글] 조각을 늘어놓아 PDF 글 조각을 만든다. 글자 폭은 글자 수 × 6 */
function items(lines: [number, [number, string][]][]): PdfItem[] {
  return lines.flatMap(([y, cells]) => cells.map(([x, s]) => ({ x, y, w: s.length * 6, h: 9, s })))
}

describe('PDF 위치로 표 다시 세우기', () => {
  it('여러 열에 걸친 머리글과 쌓인 머리글을 열마다 잇는다(병합 머리글 꼴)', () => {
    const its = items([
      [700, [[40, '2026학년도 수시모집 입시결과']]],
      [680, [[40, '학생부교과(가나지역균형)']]],
      [660, [[400, '학생부 환산등급']]],
      [648, [[40, '모집단위'], [120, '모집인원'], [200, '경쟁률'], [380, '50% Cut'], [440, '70% Cut']]],
      [630, [[40, '가학과'], [130, '12'], [205, '8.50'], [390, '1.96'], [450, '2.04']]],
      [612, [[40, '나학과'], [130, '9'], [205, '6.10'], [390, '1.63'], [450, '1.70']]],
      [590, [[40, '● 환산등급은 최종등록자 기준입니다.']]]
    ])
    const blocks = pdfItemsToBlocks(its)
    const grid = blocks.find((b) => b.kind === 'grid')
    expect(grid && grid.kind === 'grid' && grid.headRows).toBeGreaterThanOrEqual(2)
    const { rows } = extractFromLayout([{ page: '1쪽', blocks }], 2026, '가나대학교')
    expect(rows).toEqual([
      expect.objectContaining({ department: '가학과', track: '학생부교과(가나지역균형)', quota: 12, cut50: 1.96, cut70: 2.04 }),
      expect.objectContaining({ department: '나학과', cut50: 1.63, cut70: 1.7 })
    ])
  })
  it('컷 열 이름이 없으면 안내 글의 한 가지 컷으로 등급 열을 읽고 밝힌다(안내 글 컷 꼴)', () => {
    const its = items([
      [700, [[40, '[수시] 학생부종합(가나빛인재전형-면접형)']]],
      [680, [[40, '모집'], [120, '모집'], [200, '학생부']]],
      [668, [[40, '단위'], [120, '인원'], [200, '등급']]],
      [650, [[40, '가나학부'], [130, '20'], [205, '3.17']]],
      [632, [[40, '다라학과'], [130, '15'], [205, '2.57']]],
      [600, [[40, '- 본 입시결과는 최종등록자의 환산점수 기준 70% 컷의 학생의 성적임']]]
    ])
    const blocks = pdfItemsToBlocks(its)
    const r = extractFromLayout([{ page: '1쪽', blocks }], 2026, '가나대학교', '가나대 입시결과.pdf')
    expect(r.rows).toHaveLength(2)
    expect(r.rows[0]).toMatchObject({ department: '가나학부', cut70: 3.17, cut50: null, track: '[수시] 학생부종합(가나빛인재전형-면접형)' })
    expect(r.rows[0].sourceLabel).toContain('안내 글: 70% 컷')
    expect(r.notes.join(' ')).toContain("안내 글의 '70% 컷'")
  })
  it('두 줄로 넘어간 학과 이름을 한 칸으로 잇는다', () => {
    const its = items([
      [680, [[40, '모집단위'], [200, '50% 컷'], [260, '70% 컷']]],
      [660, [[40, '가나공학부 가나시스템공'], [205, '2.10'], [265, '2.30']]],
      [651, [[40, '학전공']]],
      [636, [[40, '다라학과'], [205, '3.00'], [265, '3.20']]]
    ])
    const { rows } = extractFromLayout([{ page: '1쪽', blocks: pdfItemsToBlocks(its) }], 2026, '가나대학교')
    expect(rows.map((r) => r.department)).toEqual(['가나공학부 가나시스템공학전공', '다라학과'])
  })
  it('숫자 여러 개가 한 조각으로 오면 나눈다', () => {
    const parts = splitNumbers({ x: 100, y: 10, w: 84, h: 9, s: '98.74 2.35 2.48' })
    expect(parts.map((p) => p.s)).toEqual(['98.74', '2.35', '2.48'])
    expect(parts[1].x).toBeGreaterThan(parts[0].x + 20)
    expect(splitNumbers({ x: 0, y: 0, w: 30, h: 9, s: '가학과 3' })).toHaveLength(1)
  })
})

describe('칸 값으로 적힌 컷 종류', () => {
  it("'기준Cut' 칸 값이 '70% Cut'이면 옆 등급 칸을 70% 컷으로 읽는다(칸 값 컷 꼴)", () => {
    const text = ['| 전형명 | 모집단위명 | 모집인원 | 경쟁률 | 기준Cut | 등급 |', '|---|---|---|---|---|---|', '| 교과우수 | 가학과 | 30 | 11.27 | 70% Cut | 4.2 |', '| 교과우수 | 나학과 | 11 | 13.55 | 50% Cut | 2.8 |'].join('\n')
    const { rows } = extractFromLayout([{ page: null, blocks: textToBlocks(text) }], 2026, '가나대학교')
    expect(rows).toEqual([
      expect.objectContaining({ department: '가학과', track: '교과우수', cut70: 4.2, cut50: null }),
      expect.objectContaining({ department: '나학과', cut50: 2.8, cut70: null })
    ])
  })
})
