import { describe, expect, it } from 'vitest'
import { charCount, neisBytes } from '@core/neis'
import { gaps, overallAverage, termAverages, upTo, volumeGrid } from '@core/summary'
import type { GradeRow, RecordRow } from '@shared/types'
import { termFromIndex, termIndex } from '@shared/types'

describe('NEIS 바이트', () => {
  it('영문·숫자 1, 그 밖 3, 줄바꿈 2', () => {
    expect(neisBytes('AB12')).toBe(4)
    expect(neisBytes('국어')).toBe(6)
    expect(neisBytes('가 1')).toBe(5)
    expect(neisBytes('가\n나')).toBe(8)
    expect(neisBytes('가\r\n나')).toBe(8)
    expect(charCount('가\r\n나')).toBe(3)
  })
})

describe('학기 순번', () => {
  it('학년·학기 ↔ 1~6', () => {
    expect(termIndex({ grade: 2, semester: 2 })).toBe(4)
    expect(termFromIndex(5)).toEqual({ grade: 3, semester: 1 })
  })
})

const rec = (termIndex: number, area: RecordRow['area'], text: string): RecordRow => ({
  id: 0, studentId: 1, termIndex, area, subject: null, text, sourceRef: null
})
const gr = (termIndex: number, subjectGroup: string, credits: number, rank: number | null): GradeRow => ({
  id: 0, studentId: 1, termIndex, subject: subjectGroup, subjectGroup, credits, rank, rawScore: null, mean: null, stdDev: null, achievement: null
})

describe('기준 시점 필터', () => {
  const records = [rec(1, '자율', '가나다'), rec(4, '진로', '라마'), rec(5, '진로', '바사아')]
  it('기준 시점 이후 기록은 빠진다', () => {
    expect(upTo(records, 4).map((r) => r.termIndex)).toEqual([1, 4])
  })
  it('분량 표는 기준 시점까지만 칸을 만든다', () => {
    const g = volumeGrid(records, 4)
    expect(Object.keys(g)).toEqual(['1', '2', '3', '4'])
    expect(g[1]['자율']).toBe(3)
    expect(g[4]['진로']).toBe(2)
  })
  it('공백 칸 수 = 4학기 × 5영역 − 기록 있는 칸 2', () => {
    expect(gaps(records, 4)).toHaveLength(18)
  })
})

describe('성적 평균', () => {
  const grades = [gr(1, '국어', 4, 2), gr(1, '수학', 2, 5), gr(1, '정보', 1, null), gr(2, '국어', 4, 1), gr(3, '과학', 3, 3)]
  it('단위수 가중 평균, 등급 없는 과목 제외', () => {
    expect(termAverages(grades, 2)).toEqual([
      { termIndex: 1, avg: 3 },
      { termIndex: 2, avg: 1 }
    ])
  })
  it('기준 시점과 교과 묶음 필터', () => {
    expect(overallAverage(grades, 2)).toBe(2.2) // (4×2 + 2×5 + 4×1) ÷ 10
    expect(overallAverage(grades, 3, ['과학'])).toBe(3)
    expect(overallAverage(grades, 1, ['과학'])).toBeNull()
  })
})
