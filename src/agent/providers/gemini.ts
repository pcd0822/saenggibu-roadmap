// Gemini(@google/genai). 함수 호출(functionDeclarations)로 같은 도구를 쓴다.
import { GoogleGenAI, type Content, type Part } from '@google/genai'
import type { Provider, RunRequest, RunResult } from './types'
import { ProviderError } from './types'

export class GeminiProvider implements Provider {
  readonly id = 'gemini' as const
  defaultModel = 'gemini-2.5-pro'
  private ai: GoogleGenAI

  constructor(apiKey: string) {
    this.ai = new GoogleGenAI({ apiKey })
  }

  async run(req: RunRequest): Promise<RunResult> {
    const contents: Content[] = [{ role: 'user', parts: [{ text: req.user }] }]
    const decls = req.tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.schema }))
    for (let turn = 1; turn <= req.maxTurns; turn++) {
      let res
      try {
        res = await this.ai.models.generateContent({
          model: req.model,
          contents,
          config: { systemInstruction: req.system, tools: [{ functionDeclarations: decls }], abortSignal: req.signal }
        })
      } catch (e) {
        throw mapError(e)
      }
      const calls = res.functionCalls ?? []
      const parts = res.candidates?.[0]?.content?.parts ?? []
      if (!calls.length) return { text: (res.text ?? '').trim(), turns: turn }
      contents.push({ role: 'model', parts })
      const out: Part[] = []
      for (const c of calls) {
        const r = await req.callTool(c.name ?? '', c.args ?? {})
        out.push({ functionResponse: { id: c.id, name: c.name, response: r.isError ? { error: r.text } : { output: r.text } } })
      }
      contents.push({ role: 'user', parts: out })
    }
    throw new ProviderError('도구 호출이 너무 많아 멈췄습니다. 질문을 좁혀 보세요.', 'other')
  }

  async ping(model: string): Promise<void> {
    try {
      await this.ai.models.generateContent({ model, contents: '연결 확인. "확인"이라고만 답하세요.' })
    } catch (e) {
      throw mapError(e)
    }
  }
}

function mapError(e: unknown): ProviderError {
  const msg = e instanceof Error ? e.message : String(e)
  if (/API key|401|403|PERMISSION/i.test(msg)) return new ProviderError('API 키가 맞지 않습니다. 설정에서 키를 다시 넣어 주세요.', 'auth')
  if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) return new ProviderError('호출 한도에 걸렸습니다. 잠시 뒤 다시 시도하세요.', 'rate')
  if (/fetch failed|ENOTFOUND|ECONN/i.test(msg)) return new ProviderError('인터넷 연결을 확인하세요.', 'network')
  return new ProviderError('AI 호출 오류: ' + msg.slice(0, 120), 'other')
}
