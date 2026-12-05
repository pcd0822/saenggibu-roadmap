// 진단 화면에 쓰는 계산(코드로 계산하는 것만 — AI 사용 안 함)
import { AREAS, type Area, type GradeRow, type RecordRow } from '@shared/types'

/** 기준 시점 이후 기록을 걸러 낸다. DB 조회도 같은 규칙을 쓰며, 화면에서 한 번 더 막는다. */
export function upTo<T extends { termIndex: number }>(rows: T[], asOf: number): T[] {
  return rows.filter((r) => r.termIndex <= asOf)
}

/** 학기 × 영역별 기록 분량(글자 수). 값이 0인 칸이 '기록 공백'이다. */
export function volumeGrid(records: RecordRow[], asOf: number): Record<number, Record<Area, number>> {
  const grid: Record<number, Record<Area, number>> = {}
  for (let t = 1; t <= asOf; t++) {
    grid[t] = Object.fromEntries(AREAS.map((a) => [a, 0])) as Record<Area, number>
  }
  for (const r of upTo(records, asOf)) grid[r.termIndex][r.area] += [...r.text].length
  return grid
}

export function gaps(records: RecordRow[], asOf: number): { termIndex: number; area: Area }[] {
  const g = volumeGrid(records, asOf)
  const out: { termIndex: number; area: Area }[] = []
  for (const t of Object.keys(g).map(Number)) {
    for (const a of AREAS) if (g[t][a] === 0) out.push({ termIndex: t, area: a })
  }
  return out
}

/** 학기별 단위수 가중 평균 등급. 등급이 없는 과목(성취평가만)은 뺀다. */
export function termAverages(grades: GradeRow[], asOf: number): { termIndex: number; avg: number | null }[] {
  const out: { termIndex: number; avg: number | null }[] = []
  for (let t = 1; t <= asOf; t++) {
    const rows = grades.filter((g) => g.termIndex === t && g.rank != null)
    const credits = rows.reduce((s, g) => s + g.credits, 0)
    out.push({ termIndex: t, avg: credits ? round2(rows.reduce((s, g) => s + g.rank! * g.credits, 0) / credits) : null })
  }
  return out
}

export function overallAverage(grades: GradeRow[], asOf: number, groups?: string[]): number | null {
  const rows = upTo(grades, asOf).filter((g) => g.rank != null && (!groups || groups.includes(g.subjectGroup)))
  const credits = rows.reduce((s, g) => s + g.credits, 0)
  return credits ? round2(rows.reduce((s, g) => s + g.rank! * g.credits, 0) / credits) : null
}

export const round2 = (n: number): number => Math.round(n * 100) / 100
