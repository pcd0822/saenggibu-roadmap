// AI 연결·역량 분석 실행 막대. 보내기 전에 실제로 나갈 글(가명 처리 뒤)을 보여 주고, 교사가 [보내기]를 눌러야 나간다.
import { useState } from 'react'
import { useApp } from '../store'
import { termLabel } from '@shared/types'

type Preview = Awaited<ReturnType<typeof window.api.previewAnalysis>>

export function AiAnalysisBar(): React.JSX.Element | null {
  const { settings, detail, asOf, loadAnalysis, notify, openSettings, analysis } = useApp()
  const [preview, setPreview] = useState<Preview>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  if (!detail || !settings) return null
  const off = settings.aiProvider === 'none'
  const meta = analysis?.ai?.meta

  const run = async (): Promise<void> => {
    setBusy(true)
    setMsg(null)
    try {
      const r = await window.api.runAnalysis(detail.student.id, asOf)
      if (!r.ok) setMsg(r.error ?? '실패했습니다.')
      else {
        notify(`AI 분석: 연결 ${r.links}개, 항목 ${r.items}개`)
        setMsg(r.dropped ? `검증에서 ${r.dropped}개를 뺐습니다(원문에 없는 인용, 없는 기록 번호 등).` : null)
        await loadAnalysis()
      }
      setPreview(null)
    } finally {
      setBusy(false)
    }
  }

  const start = async (): Promise<void> => {
    if (settings.showSendPreview) setPreview(await window.api.previewAnalysis(detail.student.id, asOf))
    else await run()
  }

  return (
    <div className="ai-bar">
      {off ? (
        <div className="ai-off">
          <p>AI 연결이 꺼져 있어 규칙 분석만 씁니다. AI 분석은 선택 사항이며, 기록은 가명 처리한 뒤에만 나갑니다.</p>
          <button className="btn ghost" onClick={() => openSettings(true)}>
            AI 설정
          </button>
        </div>
      ) : (
        <div className="ai-off">
          <p>
            {meta ? `최근 AI 분석: ${meta.at.slice(0, 16).replace('T', ' ')} (${meta.model}, ${meta.asOf === asOf ? '지금 기준 시점' : `${termLabel(meta.asOf)}까지 기준`})` : 'AI 로 연결과 세부 항목 수준을 다시 볼 수 있습니다. 결과는 원문 인용을 검증한 뒤 저장합니다.'}
          </p>
          {busy ? (
            <button className="btn" onClick={() => void window.api.cancelAnalysis()}>
              멈추기
            </button>
          ) : (
            <button className="btn" onClick={() => void start()} disabled={!detail.records.length}>
              AI 분석 실행
            </button>
          )}
        </div>
      )}
      {msg && <p className="error-line">{msg}</p>}
      {preview && (
        <div className="send-preview">
          <h4>보낼 내용 미리 보기 ({preview.provider}, {preview.model})</h4>
          <p className="muted small-note">
            가린 개인정보: {preview.replaced.length ? preview.replaced.map((r) => `${r.token}(${r.kind})`).join(', ') : '없음'}
          </p>
          <pre className="outgoing">{preview.user}</pre>
          <div className="row">
            <span className="spacer" />
            <button className="btn ghost" onClick={() => setPreview(null)} disabled={busy}>
              취소
            </button>
            <button className="btn primary" onClick={() => void run()} disabled={busy}>
              {busy ? '분석 중' : '보내기'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
