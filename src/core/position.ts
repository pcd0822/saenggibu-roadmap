// 입결 비교(코드 계산). AI 가 아니라 이 함수가 상향·적정·안정을 정한다.
// 기준(연구 보고서에 밝힐 값): 등급은 낮을수록 좋다.
//   안정: 학생 평균 ≤ 50% 컷 − 0.3
//   적정: 학생 평균 ≤ 70% 컷 (70% 컷이 없으면 50% 컷 + 0.3)
//   상향: 학생 평균 ≤ 70% 컷 + 0.5
//   그 밖: 도전 — 지원을 막지 않되 근거와 함께 보여 준다
// 교사가 확인(verified)하지 않은 입결은 띠를 정하지 않고 '미확인'으로 둔다.

export type Band = '안정' | '적정' | '상향' | '도전' | '미확인'

export interface CutoffRow {
  id: number
  year: number
  university: string
  department: string
  track: string
  quota: number | null
  cut50: number | null
  cut70: number | null
  verified: boolean
  source: string | null // "자료파일명 12쪽"
  method?: 'rule' | 'ai' // 읽은 방법(규칙·AI 정리)
  sourceLabel?: string | null // 컷으로 읽은 원문 열 이름
}

export interface Position {
  cutoffId: number
  band: Band
  gap50: number | null // 학생 평균 − 50% 컷 (음수면 학생이 더 좋음)
  gap70: number | null
  reason: string
}

export const BAND_RULE = { safeMargin: 0.3, reachMargin: 0.5, fallback70: 0.3 }

export function calcPosition(avg: number | null, c: CutoffRow): Position {
  const r2 = (x: number): number => Math.round(x * 100) / 100
  const gap50 = avg != null && c.cut50 != null ? r2(avg - c.cut50) : null
  const gap70 = avg != null && c.cut70 != null ? r2(avg - c.cut70) : null
  if (avg == null) return { cutoffId: c.id, band: '미확인', gap50, gap70, reason: '학생 평균 등급이 없습니다.' }
  if (!c.verified) return { cutoffId: c.id, band: '미확인', gap50, gap70, reason: '교사가 아직 확인하지 않은 입결입니다.' }
  if (c.cut50 == null && c.cut70 == null) return { cutoffId: c.id, band: '미확인', gap50, gap70, reason: '자료에 컷 값이 없습니다.' }
  const c70 = c.cut70 ?? (c.cut50 as number) + BAND_RULE.fallback70
  let band: Band
  if (c.cut50 != null && avg <= c.cut50 - BAND_RULE.safeMargin) band = '안정'
  else if (avg <= c70) band = '적정'
  else if (avg <= c70 + BAND_RULE.reachMargin) band = '상향'
  else band = '도전'
  const parts = [c.cut50 != null ? `50% 컷 ${c.cut50}` : null, c.cut70 != null ? `70% 컷 ${c.cut70}` : '70% 컷 없음(50% 컷+0.3으로 계산)'].filter(Boolean)
  return { cutoffId: c.id, band, gap50, gap70, reason: `학생 평균 ${avg} · ${parts.join(' · ')}` }
}
