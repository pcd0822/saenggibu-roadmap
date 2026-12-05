// 상담 카드·가이드북·학습지의 문서 모델(코드). 화면 미리보기·PDF·PPTX 가 모두 이 모델 하나에서 나온다.
// 학생용(가이드북·학습지)은 쉬운 말로 쓰고, 기록 원문·점수·입결은 교사가 켤 때만 넣는다.
// 어떤 문서도 생기부 문장을 대신 쓰지 않는다. 학습지는 학생이 스스로 채울 빈칸만 준다.
import type { CourseRow, GradeRow, RecordRow } from '@shared/types'
import type { DocTemplates } from '@shared/templates'
import { AREA_LABEL, termLabel } from '@shared/types'
import { COMPETENCIES, type CompKey, type Level } from './competency'
import type { Link } from './storyline'
import type { InquiryIdea } from './inquiry'
import { careerWords } from './careerWords'
import { overallAverage, termAverages } from './summary'
import { calcPosition, type Band, type CutoffRow } from './position'
import { missingCourses, ro } from './inquiry'

export type Block =
  | { t: 'p'; text: string; muted?: boolean }
  | { t: 'ul'; items: string[] }
  | { t: 'ol'; items: string[] }
  | { t: 'check'; items: string[] }
  | { t: 'table'; head: string[]; rows: string[][]; widths?: number[] }
  | { t: 'lines'; label: string; n: number }
  | { t: 'kv'; pairs: [string, string][] }

export interface DocSection {
  heading: string
  blocks: Block[]
  half?: boolean // 상담 카드에서 반 칸 너비
}

export type DocKind = '상담카드' | '가이드북' | '학습지'
export interface Doc {
  kind: DocKind
  title: string
  kicker: string
  subtitle: string
  sections: DocSection[]
  footer: string[]
}

export { DEFAULT_TEMPLATES, mergeTemplates, type DocTemplates } from '@shared/templates'

export interface ItemViewLite {
  comp: CompKey
  item: string
  final: Level
  reason: string
  by: string
}
export interface RoadmapLite {
  termIndex: number
  area: keyof typeof AREA_LABEL
  title: string
  status: string
  competency: string | null
}
export interface CounselLogLite {
  date: string
  agreements: string | null
  tasks: string | null
  nextDate: string | null
}

export interface DocInput {
  alias: string
  hopeCareer: string
  asOf: number
  records: RecordRow[]
  grades: GradeRow[]
  courses: CourseRow[]
  views: ItemViewLite[]
  links: Link[]
  linkSource: '규칙' | 'AI'
  isolated: number[]
  roadmap: RoadmapLite[]
  ideas: InquiryIdea[]
  cutoffs: CutoffRow[] // 확인한 줄만 쓴다
  logs: CounselLogLite[]
  templates: DocTemplates
}

export interface DocOptions {
  showAdmission: boolean // 학생용에 입결 위치 넣기
  showQuotes: boolean // 학생용에 기록 원문 넣기
}

const today = (): string => {
  const d = new Date()
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`
}

const recLabel = (r: RecordRow): string => `${termLabel(r.termIndex)} ${AREA_LABEL[r.area]}${r.subject ? ` ${r.subject}` : ''}`

/** 입결 위치 — 확인한 입결 가운데 희망 진로 학과 낱말에 맞는 것만 */
export function positionsFor(input: DocInput, limit = 6): { c: CutoffRow; band: Band; gap70: number | null }[] {
  const depts = careerWords(input.hopeCareer).depts
  const avg = overallAverage(input.grades, input.asOf)
  const order: Band[] = ['안정', '적정', '상향', '도전', '미확인']
  return input.cutoffs
    .filter((c) => c.verified && (!depts.length || depts.some((d) => c.department.includes(d))))
    .map((c) => {
      const p = calcPosition(avg, c)
      return { c, band: p.band, gap70: p.gap70 }
    })
    .sort((a, b) => order.indexOf(a.band) - order.indexOf(b.band) || (a.c.cut70 ?? 9) - (b.c.cut70 ?? 9))
    .slice(0, limit)
}

/** 상담 때 물어볼 질문(교사용). 기록의 빈 곳에서 나오며, 답은 학생이 한다. */
export function counselQuestions(input: DocInput, n = 5): string[] {
  const q: string[] = []
  const recs = input.records.filter((r) => r.termIndex <= input.asOf)
  for (const v of input.views.filter((x) => x.final === '보완').slice(0, 2)) q.push(`'${v.item}'이 기록에 잘 드러나지 않습니다. 그런 경험이 있었는데 기록되지 않은 것인지, 아직 해 보지 못한 것인지 물어봅니다.`)
  const iso = recs.filter((r) => input.isolated.includes(r.id)).sort((a, b) => b.termIndex - a.termIndex)[0]
  if (iso) q.push(`${recLabel(iso)} 활동은 다른 기록과 이어지지 않았습니다. 그 뒤로 더 해 본 것이 있는지 묻습니다.`)
  const miss = missingCourses(input.courses, input.hopeCareer)
  if (miss.length) q.push(`희망 진로와 관련된 ${miss.slice(0, 2).join(', ')} 과목을 들을 계획이 있는지 묻습니다.`)
  const avgs = termAverages(input.grades, input.asOf).filter((t) => t.avg != null)
  if (avgs.length >= 2) {
    const d = (avgs[avgs.length - 1].avg as number) - (avgs[0].avg as number)
    if (d >= 0.5) q.push(`평균 등급이 ${termLabel(avgs[0].termIndex)}보다 낮아졌습니다(숫자가 커짐). 공부 방법이나 시간에 바뀐 것이 있었는지 묻습니다.`)
    else if (d <= -0.5) q.push(`평균 등급이 ${termLabel(avgs[0].termIndex)}보다 좋아졌습니다. 무엇을 바꾸었는지 묻고, 그 과정을 탐구 활동과 이을 수 있는지 봅니다.`)
  }
  const strong = input.views.find((x) => x.final === '강점')
  if (strong) q.push(`강점인 '${strong.item}'을 남은 학기에 어떤 활동으로 더 보여 줄 수 있을지 함께 정합니다.`)
  q.push(`희망 진로(${input.hopeCareer || '미입력'})를 정한 계기와, 지금도 같은 마음인지 묻습니다.`)
  return [...new Set(q)].slice(0, n)
}

function planItems(input: DocInput, n: number): string[] {
  const planned = input.roadmap.filter((i) => i.termIndex > input.asOf && i.status !== '완료' && i.status !== '보류')
  const list = planned.map((i) => `${termLabel(i.termIndex)} ${AREA_LABEL[i.area]} — ${i.title}`)
  const taken = new Set(planned.map((i) => i.title))
  for (const i of input.ideas) if (list.length < n && !taken.has(i.topic)) list.push(`${termLabel(i.termIndex)} ${i.course} — ${i.topic}`)
  return list.slice(0, n)
}

export function buildCounselCard(input: DocInput): Doc {
  const strong = input.views.filter((v) => v.final === '강점').slice(0, 3)
  const weak = input.views.filter((v) => v.final === '보완').slice(0, 3)
  const pos = positionsFor(input, 5)
  const avg = overallAverage(input.grades, input.asOf)
  const sections: DocSection[] = [
    { heading: '강점', half: true, blocks: [strong.length ? { t: 'ol', items: strong.map((v) => `${v.item} — ${v.reason}`) } : { t: 'p', text: '강점으로 판정된 항목이 없습니다.', muted: true }] },
    { heading: '보완할 점', half: true, blocks: [weak.length ? { t: 'ol', items: weak.map((v) => `${v.item} — ${v.reason}`) } : { t: 'p', text: '보완으로 판정된 항목이 없습니다.', muted: true }] },
    { heading: '핵심 질문', blocks: [{ t: 'ol', items: counselQuestions(input) }] },
    { heading: '권장 활동', half: true, blocks: [{ t: 'ol', items: planItems(input, 3) }] },
    {
      heading: '전형별 위치',
      half: true,
      blocks: pos.length
        ? [
            { t: 'p', text: `${termLabel(input.asOf)}까지 전교과 평균 ${avg ?? '–'}등급, 교사가 확인한 입결만`, muted: true },
            { t: 'table', head: ['위치', '대학·학과', '70% 컷'], rows: pos.map((p) => [p.band, `${p.c.university} ${p.c.department} (${p.c.year})`, p.c.cut70 == null ? '–' : String(p.c.cut70)]), widths: [16, 64, 20] }
          ]
        : [{ t: 'p', text: '확인한 입결이 없습니다(확인 필요).', muted: true }]
    }
  ]
  return {
    kind: '상담카드',
    title: `${input.alias} 상담 카드`,
    kicker: `${termLabel(input.asOf)}까지 기록 기준 · ${today()}`,
    subtitle: `희망 진로 ${input.hopeCareer || '미입력'} · 판정은 교사 > AI > 규칙 순으로 반영`,
    sections,
    footer: [input.templates.cardFooter]
  }
}

export function buildGuidebook(input: DocInput, opt: DocOptions): Doc {
  const t = input.templates
  const note = (h: string): Block[] => (t.chapterNotes[h] ? [{ t: 'p', text: t.chapterNotes[h], muted: true }] : [])
  const recs = input.records.filter((r) => r.termIndex <= input.asOf)
  const byId = new Map(recs.map((r) => [r.id, r]))

  // 1. 스토리
  const terms = [...new Set(recs.map((r) => r.termIndex))].sort((a, b) => a - b)
  const storyRows = terms.map((ti) => {
    const rs = recs.filter((r) => r.termIndex === ti)
    return [termLabel(ti), rs.map((r) => AREA_LABEL[r.area] + (r.subject ? `(${r.subject})` : '')).join(', ')]
  })
  const links = input.links.filter((l) => byId.has(l.from) && byId.has(l.to) && l.kind !== '역량반복')
  const linkLines = links.slice(0, 6).map((l) => {
    const w = l.shared.slice(0, 2).join(', ')
    return `${recLabel(byId.get(l.from)!)} → ${recLabel(byId.get(l.to)!)} : '${w}'${ro(w)} 이어짐`
  })
  const story: Block[] = [...note('나의 생기부 스토리 한눈에 보기'), { t: 'table', head: ['학기', '기록된 활동'], rows: storyRows, widths: [22, 78] }]
  story.push(linkLines.length ? { t: 'ul', items: linkLines } : { t: 'p', text: '아직 학기를 넘어 이어진 활동이 뚜렷하지 않습니다. 로드맵에서 이어 갈 활동을 정해 봅니다.' })
  if (opt.showQuotes && links[0]) {
    const a = byId.get(links[0].from)!
    const b = byId.get(links[0].to)!
    story.push({ t: 'kv', pairs: [[recLabel(a), a.text], [recLabel(b), b.text]] })
  }

  // 2. 역량
  const compRows = COMPETENCIES.map((c) => {
    const vs = input.views.filter((v) => v.comp === c.key)
    const s = vs.filter((v) => v.final === '강점').map((v) => v.item)
    const w = vs.filter((v) => v.final === '보완').map((v) => v.item)
    return [c.label, s.join(', ') || '–', w.join(', ') || '–']
  })
  const comp: Block[] = [...note('역량 진단'), { t: 'table', head: ['역량', '잘 드러난 점', '더 채울 점'], rows: compRows, widths: [20, 40, 40] }]

  // 3. 강점·보완
  const sw: Block[] = [
    ...note('강점과 보완점'),
    { t: 'kv', pairs: [['강점', input.views.filter((v) => v.final === '강점').slice(0, 3).map((v) => v.item).join(', ') || '아직 뚜렷하지 않음'], ['보완점', input.views.filter((v) => v.final === '보완').slice(0, 3).map((v) => v.item).join(', ') || '없음']] }
  ]

  // 4. 로드맵
  const future = input.roadmap.filter((i) => i.termIndex > input.asOf).sort((a, b) => a.termIndex - b.termIndex)
  const road: Block[] = [
    ...note('학기별 로드맵'),
    future.length ? { t: 'table', head: ['학기', '영역', '활동', '상태'], rows: future.map((i) => [termLabel(i.termIndex), AREA_LABEL[i.area], i.title, i.status]), widths: [18, 16, 52, 14] } : { t: 'p', text: '아직 정한 활동이 없습니다. 상담에서 함께 정합니다.', muted: true }
  ]

  // 5. 아이디어
  const idea: Block[] = [...note('이수 과목별 탐구 아이디어')]
  for (const i of input.ideas.slice(0, 4)) idea.push({ t: 'kv', pairs: [[`${termLabel(i.termIndex)} ${i.course}`, `${i.topic}`], ['출발점', i.steps[0]], ['탐구', i.steps[1]], ['잇기', i.steps[2]]] })
  if (!input.ideas.length) idea.push({ t: 'p', text: '앞으로 들을 과목이 정해지면 채웁니다.', muted: true })

  // 6. 체크리스트
  const last = [...input.logs].sort((a, b) => b.date.localeCompare(a.date))[0]
  const tasks = (last?.tasks ?? '').split('\n').map((s) => s.replace(/^[-·•\s]+/, '').trim()).filter(Boolean)
  const checks = [...tasks, ...future.filter((i) => i.status !== '완료').slice(0, 4).map((i) => `${i.title} 준비하기`)].slice(0, 8)
  const check: Block[] = [...note('상담 후 실천 체크리스트'), checks.length ? { t: 'check', items: checks } : { t: 'p', text: '상담 일지에 할 일을 적으면 여기에 들어갑니다.', muted: true }]
  if (last?.nextDate) check.push({ t: 'p', text: `다음 상담: ${last.nextDate}` })

  const sections: DocSection[] = [
    { heading: '나의 생기부 스토리 한눈에 보기', blocks: story },
    { heading: '역량 진단', blocks: comp },
    { heading: '강점과 보완점', blocks: sw },
    { heading: '학기별 로드맵', blocks: road },
    { heading: '이수 과목별 탐구 아이디어', blocks: idea },
    { heading: '상담 후 실천 체크리스트', blocks: check }
  ]
  if (opt.showAdmission) {
    const pos = positionsFor(input)
    sections.push({
      heading: '전형별 위치',
      blocks: [...note('전형별 위치'), pos.length ? { t: 'table', head: ['위치', '대학', '학과', '전형', '연도'], rows: pos.map((p) => [p.band, p.c.university, p.c.department, p.c.track, String(p.c.year)]), widths: [12, 22, 26, 30, 10] } : { t: 'p', text: '확인한 입결이 아직 없습니다.', muted: true }]
    })
  }
  return {
    kind: '가이드북',
    title: `${input.alias}의 생기부 로드맵`,
    kicker: `${termLabel(input.asOf)} 기준 · ${today()}`,
    subtitle: `희망 진로 ${input.hopeCareer || '미입력'}`,
    sections: [{ heading: '', blocks: [{ t: 'p', text: t.guideIntro }] }, ...sections],
    footer: [t.guideFooter, ...(opt.showAdmission ? [] : ['입결·전형 위치는 이 판에서 뺐습니다.'])]
  }
}

export function buildWorksheet(input: DocInput): Doc {
  const sections: DocSection[] = input.ideas.slice(0, 3).map((i, k) => ({
    heading: `탐구 ${k + 1}. ${i.course}${ro(i.course)} 이어 가기`,
    blocks: [
      { t: 'p', text: `${termLabel(i.termIndex)} · 출발점: ${i.start ? `${i.start.label}의 '${i.start.word}'` : '희망 진로'}`, muted: true },
      { t: 'lines', label: '내가 궁금한 것을 한 문장으로 써 봅시다.', n: 2 },
      { t: 'lines', label: `${i.course} 시간에 어떤 방법으로 알아볼까요? (예: ${i.method})`, n: 3 },
      { t: 'lines', label: '알아낸 것을 진로와 어떻게 이어 볼 수 있을까요?', n: 2 }
    ]
  }))
  sections.push({ heading: '돌아보기', blocks: input.templates.worksheetQuestions.map((q) => ({ t: 'lines', label: q, n: 2 }) as Block) })
  return {
    kind: '학습지',
    title: '나의 탐구 설계 학습지',
    kicker: `${input.alias} · ${termLabel(input.asOf)} 기준`,
    subtitle: '빈칸은 스스로 채웁니다. 다 쓰면 다음 상담에 가져오세요.',
    sections,
    footer: ['이름: ____________   날짜: ____________']
  }
}
