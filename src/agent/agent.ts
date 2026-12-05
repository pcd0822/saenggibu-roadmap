// 자료 폴더 에이전트: 질문 → (가명 처리) → AI 가 도구로 자료를 찾아 읽음 → 답 + 근거.
// 가명 처리는 여기서 한 번에 보장한다: 나가는 글(질문·도구 결과) 모두 mask, 들어오는 답은 unmask.
import type { DatabaseSync } from 'node:sqlite'
import type { AgentAnswer, SendPreview, SourceRef, ToolTrace } from '@shared/types'
import { termLabel } from '@shared/types'
import { Pseudonymizer, type MaskTerm } from './pseudonymize'
import { runTool, toolSpecs, type ToolContext } from './tools'
import type { Provider } from './providers/types'
import { ProviderError } from './providers/types'

export const SYSTEM_PROMPT = `당신은 고등학교 담임 교사의 진학 상담을 돕는 자료 조수입니다.
규칙:
1. 답은 자료 폴더와 학생 기록에서 도구로 읽은 내용에만 근거합니다. 먼저 search_docs 로 찾고 read_chunk 로 원문을 읽은 뒤 답합니다.
2. 문장마다 근거를 [파일명 쪽] 또는 [학년 학기 영역] 꼴로 붙입니다.
3. 자료에서 찾지 못하면 지어내지 말고 "자료에서 확인되지 않음"이라고 씁니다. 입결 수치, 전형 규정, 생기부 기재 가능 여부는 특히 추측하지 않고 "확인 필요"로 둡니다.
4. 입결 비교의 안정·적정·상향 판단은 calc_position 결과만 씁니다. 교사가 확인하지 않은 입결은 "미확인"이라고 밝힙니다.
5. 학생의 생기부 문장을 대신 써 주지 않습니다. 교사가 기록할 때 참고할 방향 메모까지만 씁니다.
6. [학생1], [학교1] 같은 대괄호 표시는 가린 개인정보입니다. 그대로 쓰고 풀려고 하지 않습니다.
7. 쉬운 말, 합니다체로 짧게 씁니다. 목록은 '-'로 시작합니다.`

export interface AskInput {
  db: DatabaseSync
  question: string
  studentId: number | null
  asOf: number
  maskTerms: MaskTerm[]
}

function buildUser(i: AskInput, studentAlias: string | null): string {
  const ctx = studentAlias ? `지금 보는 학생: ${studentAlias}, 기준 시점: ${termLabel(i.asOf)}까지\n` : '선택한 학생 없음\n'
  return `${ctx}질문: ${i.question}`
}

function alias(db: DatabaseSync, id: number | null): string | null {
  if (id == null) return null
  return ((db.prepare('SELECT alias FROM students WHERE id = ?').get(id) as { alias: string } | undefined)?.alias ?? null)
}

/** 보내기 전 미리 보기: 실제로 나갈 글(가명 처리 뒤)을 보여 준다 */
export function previewSend(i: AskInput, provider: SendPreview['provider'], model: string): SendPreview {
  const p = new Pseudonymizer(i.maskTerms)
  const user = p.mask(buildUser(i, alias(i.db, i.studentId)))
  return { provider, model, system: SYSTEM_PROMPT, user, replaced: p.replaced() }
}

export async function ask(i: AskInput, provider: Provider, model: string, signal?: AbortSignal): Promise<AgentAnswer> {
  const p = new Pseudonymizer(i.maskTerms)
  const sources: SourceRef[] = []
  const trace: ToolTrace[] = []
  const ctx: ToolContext = {
    db: i.db,
    studentId: i.studentId,
    asOf: i.asOf,
    cite: (s) => {
      if (!sources.some((x) => x.label === s.label)) sources.push(s)
    }
  }
  const user = p.mask(buildUser(i, alias(i.db, i.studentId)))
  const leaks = Pseudonymizer.leaks(user)
  if (leaks.length) return fail(`가명 처리 뒤에도 개인정보 모양(${leaks.join(', ')})이 남아 보내지 않았습니다.`)
  try {
    const r = await provider.run({
      model,
      system: SYSTEM_PROMPT,
      user,
      tools: toolSpecs(),
      maxTurns: 10,
      signal,
      callTool: async (name, input) => {
        const out = runTool(ctx, name, input)
        const masked = p.mask(out.text)
        trace.push({ tool: name, input: p.mask(JSON.stringify(input ?? {})).slice(0, 200), summary: out.summary })
        return { text: masked, isError: out.isError }
      }
    })
    const text = p.unmask(r.text)
    const read = sources.length > 0
    return { ok: true, text: text || '자료에서 확인되지 않음', sources, trace, notFound: !read }
  } catch (e) {
    const msg = e instanceof ProviderError ? e.message : e instanceof Error ? e.message : String(e)
    return { ...fail(msg), trace, sources }
  }

  function fail(error: string): AgentAnswer {
    return { ok: false, text: '', sources: [], trace: [], error, notFound: true }
  }
}
