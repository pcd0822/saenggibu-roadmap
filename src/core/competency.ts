// 3개 역량 세부 항목 규칙 제안(코드, AI 없음). 대교협 학생부종합 평가요소의 세부 항목 이름을 쓰되,
// 수준은 '기록에 단서 낱말이 몇 건 있는가'와 성적 같은 셀 수 있는 것으로만 정한다. 교사가 고친 값이 우선한다.
import type { CourseRow, GradeRow, RecordRow } from '@shared/types'
import { careerWords } from './careerWords'
import { overallAverage, termAverages, upTo } from './summary'

export type Level = '강점' | '보통' | '보완'
export type CompKey = 'academic' | 'career' | 'community'

export const COMPETENCIES: { key: CompKey; label: string; items: string[] }[] = [
  { key: 'academic', label: '학업역량', items: ['학업성취도', '학업태도', '탐구력'] },
  { key: 'career', label: '진로역량', items: ['전공 관련 교과 이수 노력', '전공 관련 교과 성취도', '전공에 대한 관심과 이해', '진로 탐색 활동과 경험'] },
  { key: 'community', label: '공동체역량', items: ['협업과 소통 능력', '나눔과 배려', '성실성과 규칙 준수', '리더십'] }
]

export interface ItemSuggestion {
  comp: CompKey
  item: string
  level: Level
  evidenceIds: number[] // 근거 기록 id
  reason: string // 어떻게 정했는지(규칙 문장)
}

const CUES: Record<string, RegExp> = {
  학업태도: /질문|스스로|끝까지|다시 재|다시 풀|오답|노력|꾸준|계획표|확인함|찾아 고침|고침/,
  탐구력: /탐구|실험|분석|비교|원리|설계|측정|오차|가설|그래프|자료로|따져/,
  '협업과 소통 능력': /모둠|함께|협력|토론|조율|소통|나누어 씀|의견을|발표/,
  '나눔과 배려': /봉사|도움|도와|돕|안내|가르치|배려|나누어 줌|풀어 주|후배|멘토|적응|챙기/,
  '성실성과 규칙 준수': /성실|끝까지|맡은|꾸준|책임|규칙|빠짐없이|한 학기 동안|1년 동안|관리함/,
  리더십: /반장|회장|대표|부장|이끌|제안하고|기획|리더|운영을 맡/
}

function byCue(records: RecordRow[], re: RegExp): number[] {
  return records.filter((r) => re.test(r.text)).map((r) => r.id)
}

function countLevel(n: number, strong = 3): Level {
  return n >= strong ? '강점' : n >= 1 ? '보통' : '보완'
}

export function suggestItems(records: RecordRow[], grades: GradeRow[], courses: CourseRow[], hopeCareer: string, asOf: number): ItemSuggestion[] {
  const recs = upTo(records, asOf)
  const cw = careerWords(hopeCareer)
  const out: ItemSuggestion[] = []
  const push = (comp: CompKey, item: string, level: Level, evidenceIds: number[], reason: string): void => {
    out.push({ comp, item, level, evidenceIds, reason })
  }

  // 학업성취도: 전교과 평균 등급과 추이
  const avg = overallAverage(grades, asOf)
  const ta = termAverages(grades, asOf).filter((t) => t.avg != null)
  const trend = ta.length >= 2 ? (ta[ta.length - 1].avg as number) - (ta[0].avg as number) : 0
  if (avg == null) push('academic', '학업성취도', '보통', [], '석차등급이 있는 성적이 없어 판단하지 않았습니다(확인 필요).')
  else {
    const lv: Level = avg <= 2.5 ? '강점' : avg <= 4 ? '보통' : '보완'
    const tr = trend <= -0.5 ? `, 첫 학기보다 ${Math.abs(trend).toFixed(1)}등급 올랐습니다` : trend >= 0.5 ? `, 첫 학기보다 ${trend.toFixed(1)}등급 내렸습니다` : ''
    push('academic', '학업성취도', lv, [], `전교과 평균 ${avg}등급(2.5 이하 강점, 4 이하 보통)${tr}.`)
  }
  for (const item of ['학업태도', '탐구력'] as const) {
    const ids = byCue(recs, CUES[item])
    push('academic', item, countLevel(ids.length), ids, `단서 낱말이 든 기록 ${ids.length}건(3건 이상 강점).`)
  }

  // 진로역량
  const related = [...new Map(courses.filter((c) => cw.subjects.some((s) => c.subject.replace(/\s/g, '') === s.replace(/\s/g, ''))).map((c) => [c.subject.replace(/\s/g, ''), c])).values()] // 같은 과목은 한 번만
  push(
    'career',
    '전공 관련 교과 이수 노력',
    cw.subjects.length ? countLevel(related.length, 4) : '보통',
    [],
    cw.subjects.length ? `관련 과목 이수·예정 ${related.length}개(${related.map((c) => c.subject).join(', ') || '없음'}, 4개 이상 강점).` : '이 진로의 관련 과목 사전이 없어 판단하지 않았습니다(확인 필요).'
  )
  const relGrades = upTo(grades, asOf).filter((g) => g.rank != null && cw.subjects.some((s) => g.subject.replace(/\s/g, '') === s.replace(/\s/g, '')))
  const relCredits = relGrades.reduce((s, g) => s + g.credits, 0)
  const relAvg = relCredits ? Math.round((relGrades.reduce((s, g) => s + g.rank! * g.credits, 0) / relCredits) * 100) / 100 : null
  push('career', '전공 관련 교과 성취도', relAvg == null ? '보통' : relAvg <= 2.5 ? '강점' : relAvg <= 4 ? '보통' : '보완', [], relAvg == null ? '관련 과목 등급이 없어 판단하지 않았습니다(확인 필요).' : `관련 과목 평균 ${relAvg}등급.`)
  const careerIds = recs.filter((r) => cw.words.some((w) => r.text.includes(w))).map((r) => r.id)
  push('career', '전공에 대한 관심과 이해', countLevel(careerIds.length, 4), careerIds, `진로 낱말이 든 기록 ${careerIds.length}건(4건 이상 강점).`)
  const explore = recs.filter((r) => r.area === '진로' || (r.area === '동아리' && careerIds.includes(r.id))).map((r) => r.id)
  push('career', '진로 탐색 활동과 경험', countLevel(explore.length), explore, `진로활동과 진로 관련 동아리 기록 ${explore.length}건(3건 이상 강점).`)

  // 공동체역량
  for (const item of ['협업과 소통 능력', '나눔과 배려', '성실성과 규칙 준수', '리더십'] as const) {
    const ids = byCue(recs, CUES[item])
    push('community', item, countLevel(ids.length, item === '리더십' ? 2 : 3), ids, `단서 낱말이 든 기록 ${ids.length}건(${item === '리더십' ? 2 : 3}건 이상 강점).`)
  }
  return out
}

/** 수준을 축 값으로 바꾼다(강점 3, 보통 2, 보완 1 → 평균을 100점으로). 원본 점수와 계산 방법이 다르다. */
export function compScore(levels: Level[]): number | null {
  if (!levels.length) return null
  const v = levels.map((l) => (l === '강점' ? 3 : l === '보통' ? 2 : 1))
  return Math.round((v.reduce((s, x) => s + x, 0) / v.length / 3) * 100)
}
