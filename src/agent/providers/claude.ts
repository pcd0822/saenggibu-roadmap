// Claude(Anthropic 공식 SDK). 기본 모델 claude-opus-5-5.
// 서버 쪽 거절 대비(fallbacks: 'default')를 켠다 — 안전 분류기가 거절하면 같은 호출 안에서 대체 모델이 이어 받는다.
import Anthropic from '@anthropic-ai/sdk'
import type { Provider, RunRequest, RunResult } from './types'
import { ProviderError } from './types'

export class ClaudeProvider implements Provider {
  readonly id = 'claude' as const
  defaultModel = 'claude-opus-5-5'
  private client: Anthropic

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey, maxRetries: 2 })
  }

  private extra(model: string): { betas?: Anthropic.Beta.AnthropicBeta[]; fallbacks?: 'default' } {
    // 대체 모델 기능은 Opus·Sonnet 계열에서만 쓴다(Haiku 는 지원하지 않음)
    return /opus|sonnet/.test(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}
  }

  async run(req: RunRequest): Promise<RunResult> {
    const tools: Anthropic.Beta.BetaTool[] = req.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.schema as Anthropic.Beta.BetaTool['input_schema']
    }))
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: req.user }]
    for (let turn = 1; turn <= req.maxTurns; turn++) {
      let res: Anthropic.Beta.BetaMessage
      try {
        res = await this.client.beta.messages.create(
          {
            model: req.model,
            max_tokens: 16000,
            system: req.system,
            tools,
            messages,
            output_config: { effort: 'medium' },
            ...this.extra(req.model)
          },
          { signal: req.signal }
        )
      } catch (e) {
        throw mapError(e)
      }
      if (res.stop_reason === 'refusal') throw new ProviderError('AI 가 이 요청에 답하지 않았습니다. 질문을 바꿔 보세요.', 'refusal')
      // 생각 블록까지 그대로 이어 붙인다(대화 기록을 고치지 않음)
      messages.push({ role: 'assistant', content: res.content as Anthropic.Beta.BetaContentBlockParam[] })
      const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
      if (res.stop_reason !== 'tool_use' || !uses.length) {
        const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim()
        return { text, turns: turn }
      }
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = []
      for (const u of uses) {
        const r = await req.callTool(u.name, u.input)
        results.push({ type: 'tool_result', tool_use_id: u.id, content: r.text, is_error: r.isError })
      }
      messages.push({ role: 'user', content: results }) // 한 번에 모두 돌려준다
    }
    throw new ProviderError('도구 호출이 너무 많아 멈췄습니다. 질문을 좁혀 보세요.', 'other')
  }

  async ping(model: string): Promise<void> {
    try {
      await this.client.messages.create({ model, max_tokens: 16, messages: [{ role: 'user', content: '연결 확인. "확인"이라고만 답하세요.' }] })
    } catch (e) {
      throw mapError(e)
    }
  }
}

function mapError(e: unknown): ProviderError {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return new ProviderError('API 키가 맞지 않습니다. 설정에서 키를 다시 넣어 주세요.', 'auth')
  if (e instanceof Anthropic.RateLimitError) return new ProviderError('호출 한도에 걸렸습니다. 잠시 뒤 다시 시도하세요.', 'rate')
  if (e instanceof Anthropic.NotFoundError) return new ProviderError('모델 이름을 찾지 못했습니다. 설정에서 모델을 확인하세요.', 'other')
  if (e instanceof Anthropic.APIConnectionError) return new ProviderError('인터넷 연결을 확인하세요.', 'network')
  if (e instanceof Anthropic.APIError) return new ProviderError(`AI 호출 오류(${e.status ?? '알 수 없음'})`, 'other')
  if (e instanceof ProviderError) return e
  return new ProviderError(e instanceof Error ? e.message : String(e), 'other')
}
