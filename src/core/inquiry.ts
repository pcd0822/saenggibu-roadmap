// 탐구활동 아이디어(코드). 이미 있는 기록의 낱말 + 앞으로 들을 과목 + 진로 낱말을 묶어 '활동 아이디어'를 만든다.
// 생기부 문장이 아니다. 출발점(근거 기록) → 탐구(과목의 방법) → 잇기(다음 학기·진로) 세 단계 틀로만 보여 준다.
import type { CourseRow, RecordRow } from '@shared/types'
import { AREA_LABEL, termLabel } from '@shared/types'
import { careerWords } from './careerWords'
import { keywords } from './storyline'

export interface InquiryIdea {
  id: string
  course: string
  termIndex: number
  topic: string // 짧은 주제 이름(명사구)
  start: { recordId: number; label: string; word: string } | null
  steps: [string, string, string] // 출발점 · 탐구 · 잇기
  method: string
  target: '학업' | '진로' | '공동체'
  checkWords: string[] // 기재요령에서 찾아볼 낱말
}

const METHOD: [RegExp, string, string[]][] = [
  [/수학|미적분|기하|확률|통계|대수/, '자료를 수식이나 그래프로 모형화해 바뀌는 조건마다 결과를 견준다', ['교외', '대회']],
  [/물리|화학|생명|지구|과학|환경|보건/, '변인 하나를 정해 측정을 되풀이하고 오차의 까닭을 따진다', ['실험', '교외', '논문']],
  [/정보|프로그래밍|인공지능|컴퓨터/, '작은 프로그램으로 구현해 두 방법의 결과와 걸린 시간을 견준다', ['교외', '대회', '자격']],
  [/국어|문학|독서|언어|화법|작문|고전|매체/, '같은 주제를 다룬 글 두 편을 견주어 읽고 관점 차이를 정리한다', ['도서', '교외']],
  [/사회|경제|윤리|정치|법|지리|역사|문화/, '공개 통계나 짧은 설문으로 자료를 모아 원인과 결과를 나누어 본다', ['설문', '교외']],
  [/영어|외국어|일본어|중국어/, '외국 자료 한두 편을 읽고 국내 자료와 견주어 요약한다', ['교외', '어학']],
  [/교육|심리/, '작은 관찰 기록을 남기고 이론 하나에 비추어 해석한다', ['교외', '봉사']]
]

/** 받침에 따라 '로'·'으로'. 받침이 없거나 ㄹ 받침이면 '로' */
export function ro(word: string): string {
  const ch = word.trim().slice(-1)
  const code = ch.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return /[ⅠⅡⅢ]$/.test(ch) ? '로' : '(으)로'
  const jong = code % 28
  return jong === 0 || jong === 8 ? '로' : '으로'
}

export function suggestInquiries(records: RecordRow[], courses: CourseRow[], hopeCareer: string, asOf: number, limit = 5): InquiryIdea[] {
  const cw = careerWords(hopeCareer)
  const recs = records.filter((r) => r.termIndex <= asOf)
  // 앞으로 들을 과목(기준 시점 뒤) — 없으면 지금 학기 과목
  let ahead = courses.filter((c) => c.termIndex > asOf)
  if (!ahead.length) ahead = courses.filter((c) => c.termIndex === asOf)
  const related = (s: string): boolean => cw.subjects.some((x) => x.replace(/\s/g, '') === s.replace(/\s/g, ''))
  ahead = [...ahead].sort((a, b) => Number(related(b.subject)) - Number(related(a.subject)) || a.termIndex - b.termIndex)
  ahead = ahead.filter((c, i) => ahead.findIndex((x) => x.subject.replace(/\s/g, '') === c.subject.replace(/\s/g, '')) === i) // 과목마다 아이디어 하나

  // 출발점 후보: 진로 낱말이 든 기록 가운데 최근 것 우선
  const starts = recs
    .map((r) => ({ r, hits: cw.words.filter((w) => r.text.includes(w)), kw: keywords(r.text) }))
    .filter((x) => x.hits.length || x.kw.length)
    .sort((a, b) => b.hits.length - a.hits.length || b.r.termIndex - a.r.termIndex)

  const out: InquiryIdea[] = []
  const usedStart = new Set<number>()
  for (const c of ahead) {
    if (out.length >= limit) break
    const m = METHOD.find(([re]) => re.test(c.subject))
    if (!m) continue
    const s = starts.find((x) => !usedStart.has(x.r.id)) ?? starts[0]
    if (s) usedStart.add(s.r.id)
    const flat = c.subject.replace(/\s/g, '')
    const pickWord = (ws: string[]): string | undefined => ws.find((w) => !flat.includes(w) && !w.includes(flat)) ?? ws[0]
    const word = s ? (pickWord(s.hits) ?? pickWord(s.kw)!) : (cw.words[0] ?? hopeCareer)
    const label = s ? `${termLabel(s.r.termIndex)} ${AREA_LABEL[s.r.area]}${s.r.subject ? ` ${s.r.subject}` : ''}` : ''
    out.push({
      id: `${c.subject}-${c.termIndex}`,
      course: c.subject,
      termIndex: c.termIndex,
      topic: `${word}, ${c.subject}${ro(c.subject)} 다시 보기`,
      start: s ? { recordId: s.r.id, label, word } : null,
      steps: [
        s ? `${label} 기록의 '${word}'에서 생긴 질문을 한 문장으로 적는다.` : `희망 진로(${hopeCareer || '미입력'})와 관련해 궁금한 점을 한 문장으로 적는다.`,
        `${termLabel(c.termIndex)} ${c.subject}에서 ${m[1]}.`,
        related(c.subject) ? `결과를 희망 진로(${hopeCareer})의 실제 문제와 잇고, 다음 학기 과목에서 이어 갈 질문을 남긴다.` : `결과에서 생긴 새 질문을 다음 학기 활동으로 넘긴다.`
      ],
      method: m[1],
      target: related(c.subject) ? '진로' : '학업',
      checkWords: m[2]
    })
  }
  return out
}

/** 희망 진로 관련 과목 가운데 아직 이수·예정이 없는 것 */
export function missingCourses(courses: CourseRow[], hopeCareer: string): string[] {
  const have = new Set(courses.map((c) => c.subject.replace(/\s/g, '')))
  return careerWords(hopeCareer).subjects.filter((s) => !have.has(s.replace(/\s/g, '')))
}
