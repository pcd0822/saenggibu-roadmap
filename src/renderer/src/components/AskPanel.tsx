// 자료에 묻기: 질문 → (미리 보기: 실제로 나갈 글) → AI 답 + 근거 + 도구 호출 기록.
import { useState } from 'react'
import type { AgentAnswer, SendPreview } from '@shared/types'
import { useApp } from '../store'

export function AskPanel({ withStudent, placeholder }: { withStudent: boolean; placeholder: string }): React.JSX.Element {
  const { settings, selectedId, asOf, showEvidence, openSettings } = useApp()
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<SendPreview | null>(null)
  const [answer, setAnswer] = useState<AgentAnswer | null>(null)
  const sid = withStudent ? selectedId : null
  const off = !settings || settings.aiProvider === 'none'

  const start = async (): Promise<void> => {
    if (!q.trim()) return
    if (settings?.showSendPreview) setPreview(await window.api.previewAsk(q, sid, asOf))
    else await send()
  }

  const send = async (): Promise<void> => {
    setPreview(null)
    setBusy(true)
    setAnswer(null)
    try {
      setAnswer(await window.api.ask(q, sid, asOf))
    } finally {
      setBusy(false)
    }
  }

  const openSource = async (chunkId?: number, label?: string): Promise<void> => {
    if (chunkId == null) return
    const c = await window.api.readChunk(chunkId)
    if (c) showEvidence({ kind: 'doc', title: c.relPath, body: c.body, source: label ?? c.relPath + (c.page ? ' ' + c.page : '') })
  }

  if (off)
    return (
      <div className="ai-off">
        <p>AI 연결이 꺼져 있습니다. 검색은 AI 없이 됩니다. 자료를 읽고 근거와 함께 답하게 하려면 AI 를 연결하세요.</p>
        <button className="btn" onClick={() => openSettings(true)}>
          AI 연결 설정
        </button>
      </div>
    )

  return (
    <div className="ask">
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault()
          void start()
        }}
      >
        <label className="sr-only" htmlFor="ask-q">
          질문
        </label>
        <textarea id="ask-q" rows={2} value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} maxLength={2000} />
        <div className="row">
          {busy ? (
            <>
              <span className="muted">자료를 찾고 읽는 중입니다</span>
              <button type="button" className="btn" onClick={() => void window.api.cancelAsk()}>
                멈추기
              </button>
            </>
          ) : (
            <button className="btn primary" disabled={!q.trim()}>
              {settings?.showSendPreview ? '보낼 내용 보기' : '묻기'}
            </button>
          )}
        </div>
      </form>

      {preview && (
        <div className="send-preview" role="region" aria-label="외부 전송 미리보기">
          <h4>외부로 나갈 내용</h4>
          <p className="hint">
            {preview.provider === 'ollama' ? '이 PC 의 로컬 모델' : preview.provider === 'claude' ? 'Claude' : 'Gemini'}({preview.model})로 아래 글만 나갑니다. 이름·학번·학교·연락처는 대괄호 표시로 바뀌었고, 답이 오면 앱 안에서만 되돌립니다. 자료를 읽은 결과도 같은 방식으로 가린 뒤 보냅니다.
          </p>
          <pre className="outgoing">{preview.user}</pre>
          <p className="hint">
            가린 항목: {preview.replaced.length ? preview.replaced.map((r) => r.token).join(', ') : '없음'}
          </p>
          <div className="row">
            <button className="btn primary" onClick={() => void send()}>
              보내기
            </button>
            <button className="btn" onClick={() => setPreview(null)}>
              취소
            </button>
          </div>
        </div>
      )}

      {answer && (
        <div className="answer">
          <p className="ai-label">AI 초안입니다. 교사가 검토한 뒤 쓰세요.{answer.notFound && answer.ok ? ' 자료에서 근거를 읽지 못했습니다.' : ''}</p>
          {answer.ok ? <div className="answer-text">{answer.text}</div> : <p className="error-line">{answer.error}</p>}
          {answer.sources.length > 0 && (
            <>
              <h4>근거</h4>
              <ul className="sources">
                {answer.sources.map((s) => (
                  <li key={s.label}>
                    {s.chunkId != null ? (
                      <button className="cell-link" onClick={() => void openSource(s.chunkId, s.label)}>
                        {s.label}
                      </button>
                    ) : (
                      s.label
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {answer.trace.length > 0 && (
            <details className="trace">
              <summary>도구 호출 기록 {answer.trace.length}회</summary>
              <ol>
                {answer.trace.map((t, i) => (
                  <li key={i}>
                    <code>{t.tool}</code> {t.input} → {t.summary}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
