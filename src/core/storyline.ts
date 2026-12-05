// 규칙 분석(코드, AI 없음): 기록마다 낱말을 뽑고, 학기가 이어지는 기록 사이의 공통 낱말로 연결 후보를 만든다.
// 모든 연결에는 근거(공통 낱말)가 붙는다. 이 결과는 '후보'이며 교사가 원문을 보고 판단한다.
import type { Area, RecordRow } from '@shared/types'
import { careerWords } from './careerWords'

export const LINK_KINDS = ['주제심화', '동기탐구', '교과융합', '진로일관', '역량반복'] as const
export type LinkKind = (typeof LINK_KINDS)[number]
export type Confidence = '높음' | '중간' | '낮음'

export interface Unit {
  recordId: number
  termIndex: number
  area: Area
  keywords: string[]
  careerHits: string[] // 진로 낱말과 겹친 것
  activity: string | null
  tags: ('학업' | '진로' | '공동체')[]
}

export interface Link {
  from: number // record id (앞 학기)
  to: number // record id (뒤 학기 또는 같은 학기 다른 영역)
  kind: LinkKind
  evidence: string
  confidence: Confidence
  shared: string[]
}

export interface StoryMetrics {
  links: number
  isolated: number[] // 연결 없는 기록 id
  careerRate: number // 진로 낱말이 든 기록 비율(0~1)
  longestChain: number // 학기를 넘어 이어진 가장 긴 연결 사슬(기록 수)
}

// 조사·어미를 떼는 간단한 규칙(형태소 분석기 없이). 완벽하지 않으므로 공통 낱말은 두 글자 이상만 쓴다.
const SUFFIX = /(으로써|으로서|에서는|에게서|으로|에서|에게|까지|부터|처럼|보다|이라는|라는|이며|하며|하고|하여|해서|했고|하는|하던|한다|했다|하기|하게|함|했음|됨|되어|되는|된|을|를|이|가|은|는|의|에|와|과|도|만|로|들|적|인)$/
const STOP = new Set(
  '활동 탐구 참여 수업 과정 방법 내용 단원 결과 자신 친구 친구들 모둠 학생 학급 시간 생각 이해 설명 정리 발표 조사 비교 관련 대한 통해 위해 가지 경우 부분 모습 하나 다른 같은 여러 이후 다음 처음 직접 함께 바탕 사례 주제 문제 자료 의견 질문 이유 까닭 차이 방식 계획 운영 기록 학기 학년 동안 무렵 시기 개를 세 두 한 것 수 등 및 더 또 잘 꼭 바로 그대로 스스로 학교 교실 동아리 모둠원 역할 자주 먼저 시작 가능성 어떻게 주변 따라 있다 위한 통한 대해 모든 각각 서로 새로 다시 실제'.split(' ')
)

// 서술어 조각(배운, 만들어, 나누어, 달라질 …)은 낱말에서 뺀다
const VERBISH = /(고|며|어|아|해|운|던|질|게|려|도록|니|워|져|쳐|러|웠|았|었|겠)$/

export function keywords(text: string): string[] {
  const freq = new Map<string, number>()
  for (const raw of text.split(/[^가-힣A-Za-z0-9Ⅰ-Ⅻ]+/)) {
    let w = raw
    for (let i = 0; i < 2; i++) w = w.replace(SUFFIX, '')
    if ([...w].length < 2 || STOP.has(w) || /^\d+$/.test(w) || VERBISH.test(w)) continue
    freq.set(w, (freq.get(w) ?? 0) + 1)
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([w]) => w)
}

const ACT: [RegExp, string][] = [
  [/실험|측정|배지|시료/, '실험·측정'],
  [/설문|인터뷰|조사/, '조사'],
  [/프로그램|코드|앱|제작|만들/, '제작'],
  [/토론|논쟁/, '토론'],
  [/발표|안내문|원고|대본|글/, '글·발표'],
  [/봉사|가르|도우|안내/, '봉사·나눔'],
  [/읽|도서|책/, '독서']
]
const TAG_RE = {
  학업: /탐구|실험|분석|비교|원리|설계|측정|오차|증명|계산|자료로|그래프/,
  공동체: /함께|협력|모둠원|배려|학급|친구들|안내|봉사|제안|조율|나누어|건의|도우미|반장/
}

export function buildUnits(records: RecordRow[], hopeCareer: string): Unit[] {
  const cw = careerWords(hopeCareer).words
  return records.map((r) => {
    const kw = keywords(r.text)
    const careerHits = cw.filter((w) => r.text.includes(w))
    const tags: Unit['tags'] = []
    if (TAG_RE.학업.test(r.text) || r.area === '교과세특') tags.push('학업')
    if (careerHits.length || r.area === '진로') tags.push('진로')
    if (TAG_RE.공동체.test(r.text) || r.area === '자율' || r.area === '행동특성') tags.push('공동체')
    return { recordId: r.id, termIndex: r.termIndex, area: r.area, keywords: kw.slice(0, 30), careerHits, activity: ACT.find(([re]) => re.test(r.text))?.[1] ?? null, tags }
  })
}

/** 비슷한 낱말(한쪽이 다른 쪽을 품음, 예: 하천 ⊂ 하천의) 도 공통으로 본다 */
function sharedWords(a: Unit, b: Unit): string[] {
  const out = new Set<string>()
  for (const x of a.keywords) for (const y of b.keywords) if (x === y || (x.length >= 2 && y.length >= 2 && (x.startsWith(y) || y.startsWith(x)))) out.add(x.length <= y.length ? x : y)
  return [...out]
}

const MOTIVE: Area[] = ['진로', '자율']

export function findLinks(units: Unit[], records: RecordRow[]): Link[] {
  const byId = new Map(records.map((r) => [r.id, r]))
  const cand: (Link & { score: number })[] = []
  for (const a of units) {
    for (const b of units) {
      if (a === b) continue
      if (a.termIndex > b.termIndex || (a.termIndex === b.termIndex && (a.area === b.area || a.recordId > b.recordId))) continue
      const shared = sharedWords(a, b)
      const career = a.careerHits.filter((w) => b.careerHits.includes(w))
      if (!shared.length && !career.length) continue
      const ra = byId.get(a.recordId)!
      const rb = byId.get(b.recordId)!
      let kind: LinkKind
      if (ra.area === '교과세특' && rb.area === '교과세특' && ra.subject && rb.subject && !sameFamily(ra.subject, rb.subject)) kind = '교과융합'
      else if (MOTIVE.includes(ra.area) && !MOTIVE.includes(rb.area) && a.termIndex <= b.termIndex) kind = '동기탐구'
      else if (a.termIndex < b.termIndex && (ra.area === rb.area || sameFamily(ra.subject ?? '', rb.subject ?? ''))) kind = '주제심화'
      else if (career.length) kind = '진로일관'
      else if (shared.length >= 2) kind = '주제심화'
      else kind = '역량반복'
      const words = [...new Set([...shared, ...career])]
      const score = shared.length + career.length * 0.5
      const confidence: Confidence = score >= 3 ? '높음' : score >= 2 ? '중간' : '낮음'
      if (kind === '역량반복' && confidence === '낮음') continue
      cand.push({ from: a.recordId, to: b.recordId, kind, shared: words, confidence, score, evidence: `공통 낱말: ${words.slice(0, 5).join(', ')}` })
    }
  }
  // 기록마다 나가는 연결은 점수 높은 3개까지(화면이 엉키지 않게)
  const out: Link[] = []
  const count = new Map<number, number>()
  for (const l of cand.sort((x, y) => y.score - x.score)) {
    const n = count.get(l.from) ?? 0
    if (n >= 3) continue
    count.set(l.from, n + 1)
    const { score: _s, ...link } = l
    out.push(link)
  }
  return out
}

function sameFamily(a: string, b: string): boolean {
  const base = (s: string): string => s.replace(/[ⅠⅡⅢ]|\s|과제 연구|독해와 작문/g, '')
  return !!a && !!b && (base(a) === base(b) || base(a).startsWith(base(b)) || base(b).startsWith(base(a)))
}

export function storyMetrics(records: RecordRow[], units: Unit[], links: Link[]): StoryMetrics {
  const touched = new Set(links.flatMap((l) => [l.from, l.to]))
  const isolated = records.filter((r) => !touched.has(r.id)).map((r) => r.id)
  const careerRate = units.length ? units.filter((u) => u.careerHits.length > 0).length / units.length : 0
  // 사슬: 학기가 넘어가는 연결만 따라가는 가장 긴 경로(기록 수). 같은 학기 안 연결과 역량 반복은 뺀다
  const term = new Map(records.map((r) => [r.id, r.termIndex]))
  const next = new Map<number, number[]>()
  for (const l of links) if (l.kind !== '역량반복' && term.get(l.from)! < term.get(l.to)!) next.set(l.from, [...(next.get(l.from) ?? []), l.to])
  const memo = new Map<number, number>()
  const depth = (id: number, seen: Set<number>): number => {
    if (memo.has(id)) return memo.get(id)!
    let best = 1
    for (const n of next.get(id) ?? []) if (!seen.has(n)) best = Math.max(best, 1 + depth(n, new Set([...seen, n])))
    memo.set(id, best)
    return best
  }
  const longestChain = records.reduce((m, r) => Math.max(m, depth(r.id, new Set([r.id]))), records.length ? 1 : 0)
  return { links: links.length, isolated, careerRate: Math.round(careerRate * 100) / 100, longestChain }
}

export function analyzeStory(records: RecordRow[], hopeCareer: string): { units: Unit[]; links: Link[]; metrics: StoryMetrics } {
  const units = buildUnits(records, hopeCareer)
  const links = findLinks(units, records)
  return { units, links, metrics: storyMetrics(records, units, links) }
}
