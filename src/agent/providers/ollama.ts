// Ollama(이 PC 에서 도는 로컬 모델). 학생 자료가 PC 밖으로 나가지 않는다. 주소는 설정의 ollamaUrl.
// Ollama 는 공식 SDK 대신 로컬 HTTP API(/api/chat)를 쓴다.
import type { Provider, RunRequest, RunResult } from './types'
import { ProviderError } from './types'

interface OllamaMsg {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: { function: { name: string; arguments: unknown } }[]
  tool_name?: string
}

export class OllamaProvider implements Provider {
  readonly id = 'ollama' as const
  defaultModel = 'qwen3:8b'

  constructor(private baseUrl: string) {
    const u = new URL(baseUrl)
    // 로컬 주소만 허용한다(학생 자료가 다른 컴퓨터로 가지 않도록)
    if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(u.hostname)) throw new ProviderError('Ollama 주소는 이 PC(127.0.0.1)만 쓸 수 있습니다.', 'other')
  }

  private async chat(body: unknown, signal?: AbortSignal): Promise<{ message: OllamaMsg }> {
    let r: Response
    try {
      r = await fetch(new URL('/api/chat', this.baseUrl), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
    } catch {
      throw new ProviderError('Ollama 가 켜져 있는지 확인하세요.', 'network')
    }
    if (r.status === 404) throw new ProviderError('모델을 찾지 못했습니다. `ollama pull 모델이름`으로 받아 두세요.', 'other')
    if (!r.ok) throw new ProviderError(`Ollama 오류(${r.status})`, 'other')
    return (await r.json()) as { message: OllamaMsg }
  }

  async run(req: RunRequest): Promise<RunResult> {
    const messages: OllamaMsg[] = [
      { role: 'system', content: req.system },
      { role: 'user', content: req.user }
    ]
    const tools = req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } }))
    for (let turn = 1; turn <= req.maxTurns; turn++) {
      const { message } = await this.chat({ model: req.model, messages, tools, stream: false }, req.signal)
      messages.push(message)
      const calls = message.tool_calls ?? []
      if (!calls.length) return { text: (message.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(), turns: turn }
      for (const c of calls) {
        const args = typeof c.function.arguments === 'string' ? safeJson(c.function.arguments) : c.function.arguments
        const r = await req.callTool(c.function.name, args)
        messages.push({ role: 'tool', content: r.text, tool_name: c.function.name })
      }
    }
    throw new ProviderError('도구 호출이 너무 많아 멈췄습니다. 질문을 좁혀 보세요.', 'other')
  }

  async ping(model: string): Promise<void> {
    await this.chat({ model, messages: [{ role: 'user', content: '확인' }], stream: false })
  }
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}
