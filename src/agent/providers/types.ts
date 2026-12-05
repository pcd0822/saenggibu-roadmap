// AI 공급자 공통 틀. 공급자마다 도구 호출 형식이 달라도 이 모양으로 맞춘다.
// 공급자 코드는 가명 처리된 글만 받는다(agent.ts 가 보장).

export interface ToolSpec {
  name: string
  description: string
  schema: Record<string, unknown> // JSON Schema(object)
}

export interface RunRequest {
  model: string
  system: string
  user: string
  tools: ToolSpec[]
  /** 도구를 실행하고 가명 처리된 결과 글을 돌려준다 */
  callTool: (name: string, input: unknown) => Promise<{ text: string; isError: boolean }>
  maxTurns: number
  signal?: AbortSignal
}

export interface RunResult {
  text: string
  turns: number
}

export interface Provider {
  readonly id: 'claude' | 'gemini' | 'ollama' | 'fake'
  defaultModel: string
  run(req: RunRequest): Promise<RunResult>
  /** 연결 확인(짧은 호출). 실패하면 throw */
  ping(model: string): Promise<void>
}

export class ProviderError extends Error {
  constructor(message: string, readonly kind: 'auth' | 'rate' | 'network' | 'refusal' | 'other') {
    super(message)
  }
}
