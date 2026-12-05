// AI 연결·역량 분석(선택). 기록을 가명 처리해 보내고, AI 는 submit_analysis 도구 한 번으로 결과를 낸다.
// 돌아온 결과는 그대로 믿지 않는다: 없는 기록 번호, 시간을 거스르는 연결, 원문에 없는 인용은 뺀다.
import { z } from 'zod'
import type { RecordRow } from '@shared/types'
import { AREA_LABEL, termLabel } from '@shared/types'
import { LINK_KINDS, type Link } from '@core/storyline'
import { COMPETENCIES, type Level } from '@core/competency'
import { Pseudonymizer, type MaskTerm } from './pseudonymize'
import type { Provider, ToolSpec } from './providers/types'
import { ProviderError } from './providers/types'

const ITEMS = COMPETENCIES.flatMap((c) => c.items) as [string, ...string[]]

const Submit = z.object({
  links: z
    .array(
      z.object({
        from: z.number().int().describe('앞 기록 번호(R 뒤 숫자)'),
        to: z.number().int().describe('뒤 기록 번호'),
        kind: z.enum(LINK_KINDS),
        evidence: z.string().max(80).describe('두 기록 가운데 한쪽 원문에서 그대로 옮긴 짧은 구절'),
        confidence: z.enum(['높음', '중간', '낮음'])
      })
    )
    .max(40),
  items: z
    .array(
      z.object({
        item: z.enum(ITEMS),
        level: z.enum(['강점', '보통', '보완']),
        evidence_ids: z.array(z.number().int()).max(8),
        note: z.string().max(160).describe('판정 까닭 한 문장. 생기부 문장을 쓰지 않는다')
      })
    )
    .max(11)
})
type SubmitT = z.infer<typeof Submit>

export const ANALYZE_SYSTEM = `당신은 고등학교 담임 교사가 학생부 기록의 흐름을 살피도록 돕는 조수입니다.
주어진 기록(R번호)만 보고 판단하고, submit_analysis 도구를 딱 한 번 불러 결과를 냅니다.
규칙:
1. 연결은 앞 학기 기록(from)에서 같거나 뒤 학기 기록(to)으로만 긋습니다. 종류: 주제심화(같은 주제를 더 깊게), 동기탐구(진로·자율 활동의 관심이 탐구로 이어짐), 교과융합(다른 과목 내용을 엮음), 진로일관(희망 진로와 같은 방향), 역량반복(같은 역량이 되풀이됨).
2. evidence 에는 두 기록 가운데 한쪽 원문에 실제로 있는 구절을 그대로 옮깁니다. 지어내지 않습니다.
3. 세부 항목 수준(강점·보통·보완)은 근거 기록 번호와 함께 냅니다. 근거가 없으면 보완 또는 보통으로 두고 note 에 "근거 부족"이라고 씁니다.
4. 학생의 생기부 문장을 대신 써 주지 않습니다. note 는 판정 까닭만 짧게 씁니다.
5. [학생1] 같은 대괄호 표시는 가린 개인정보입니다. 그대로 둡니다.`

export function buildAnalyzeUser(alias: string, hopeCareer: string, asOf: number, records: RecordRow[]): string {
  // 기록 번호는 DB id 가 아니라 1부터 매긴 순번(다섯 자리 id 가 학번처럼 가려지는 일을 막는다)
  const lines = records.map((r, i) => `R${i + 1} [${termLabel(r.termIndex)} ${AREA_LABEL[r.area]}${r.subject ? ' ' + r.subject : ''}] ${r.text}`)
  return `학생: ${alias}\n희망 진로: ${hopeCareer || '미입력'}\n기준 시점: ${termLabel(asOf)}까지\n세부 항목: ${ITEMS.join(', ')}\n\n기록:\n${lines.join('\n')}`
}

export interface AiAnalysisResult {
  ok: boolean
  error?: string
  links: Link[]
  items: { item: string; level: Level; evidenceIds: number[]; note: string }[]
  dropped: number
}

/** 결과 검증: 없는 번호·시간 역행·원문에 없는 인용을 뺀다 */
export function validateAnalysis(raw: SubmitT, records: RecordRow[], unmask: (s: string) => string): Omit<AiAnalysisResult, 'ok'> {
  const byNo = new Map(records.map((r, i) => [i + 1, r]))
  const norm = (s: string): string => s.replace(/\s+/g, '')
  let dropped = 0
  const links: Link[] = []
  const seen = new Set<string>()
  for (const l of raw.links) {
    const a = byNo.get(l.from)
    const b = byNo.get(l.to)
    const ev = unmask(l.evidence).replace(/^["'“‘]|["'”’]$/g, '').trim()
    const quoted = !!a && !!b && ev.length >= 2 && (norm(a.text).includes(norm(ev)) || norm(b.text).includes(norm(ev)))
    const key = `${l.from}-${l.to}`
    if (!a || !b || a === b || a.termIndex > b.termIndex || !quoted || seen.has(key)) {
      dropped++
      continue
    }
    seen.add(key)
    links.push({ from: a.id, to: b.id, kind: l.kind, evidence: `“${ev}”`, confidence: l.confidence, shared: [] })
  }
  const items = raw.items.map((i) => ({ item: i.item, level: i.level, evidenceIds: i.evidence_ids.map((n) => byNo.get(n)?.id).filter((id): id is number => id != null), note: unmask(i.note) }))
  return { links, items, dropped }
}

export function previewAnalyze(alias: string, hopeCareer: string, asOf: number, records: RecordRow[], maskTerms: MaskTerm[]): { system: string; user: string; replaced: { token: string; kind: string }[] } {
  const p = new Pseudonymizer(maskTerms)
  const user = p.mask(buildAnalyzeUser(alias, hopeCareer, asOf, records))
  return { system: ANALYZE_SYSTEM, user, replaced: p.replaced() }
}

export async function analyzeWithAi(
  input: { alias: string; hopeCareer: string; asOf: number; records: RecordRow[]; maskTerms: MaskTerm[] },
  provider: Provider,
  model: string,
  signal?: AbortSignal
): Promise<AiAnalysisResult> {
  const p = new Pseudonymizer(input.maskTerms)
  const user = p.mask(buildAnalyzeUser(input.alias, input.hopeCareer, input.asOf, input.records))
  const leaks = Pseudonymizer.leaks(user)
  if (leaks.length) return { ok: false, error: `가명 처리 뒤에도 개인정보 모양(${leaks.join(', ')})이 남아 보내지 않았습니다.`, links: [], items: [], dropped: 0 }
  const schema = z.toJSONSchema(Submit) as Record<string, unknown>
  delete schema.$schema
  const tool: ToolSpec = { name: 'submit_analysis', description: '연결과 세부 항목 판정을 한 번에 제출합니다.', schema }
  let got: SubmitT | null = null
  let lastErr = ''
  try {
    await provider.run({
      model,
      system: ANALYZE_SYSTEM,
      user,
      tools: [tool],
      maxTurns: 3,
      signal,
      callTool: async (name, raw) => {
        if (name !== 'submit_analysis') return { text: '알 수 없는 도구입니다.', isError: true }
        const r = Submit.safeParse(raw)
        if (!r.success) {
          lastErr = r.error.issues[0]?.message ?? '형식 오류'
          return { text: `형식이 맞지 않습니다: ${lastErr}. 다시 제출하세요.`, isError: true }
        }
        got = r.data
        return { text: '받았습니다. 끝내세요.', isError: false }
      }
    })
  } catch (e) {
    return { ok: false, error: e instanceof ProviderError || e instanceof Error ? e.message : String(e), links: [], items: [], dropped: 0 }
  }
  if (!got) return { ok: false, error: `AI 가 결과를 내지 않았습니다${lastErr ? `(${lastErr})` : ''}.`, links: [], items: [], dropped: 0 }
  return { ok: true, ...validateAnalysis(got, input.records, (s) => p.unmask(s)) }
}
