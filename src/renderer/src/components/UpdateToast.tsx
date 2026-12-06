// 새 버전 알림(오른쪽 아래에 머무는 토스트). 사라지지 않고, 교사가 고를 때까지 남는다.
// [지금 설치] → 앱이 설치 파일을 받아 확인한 뒤 설치 프로그램을 띄우고 닫힌다. 자료는 그대로 남는다.
import { useEffect, useState } from 'react'
import type { UpdateInfo, UpdateProgress } from '@core/update'

type View = { kind: 'available' } | { kind: 'downloading'; pct: number } | { kind: 'starting' } | { kind: 'error'; message: string }

export function UpdateToast(): React.JSX.Element | null {
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [view, setView] = useState<View>({ kind: 'available' })
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    const off1 = window.api.onUpdateAvailable((u) => setInfo(u))
    const off2 = window.api.onUpdateProgress((p: UpdateProgress) => {
      if (p.state === 'downloading') setView({ kind: 'downloading', pct: p.total ? Math.min(100, Math.round((p.received / p.total) * 100)) : 0 })
      else if (p.state === 'starting') setView({ kind: 'starting' })
    })
    return () => {
      off1()
      off2()
    }
  }, [])

  if (!info || hidden) return null

  const install = async (): Promise<void> => {
    if (!info.asset) {
      void window.api.openUpdateNotes()
      return
    }
    setView({ kind: 'downloading', pct: 0 })
    const r = await window.api.installUpdate()
    if (!r.ok) setView({ kind: 'error', message: r.message ?? '설치 파일을 받지 못했습니다.' })
  }
  const mb = info.asset ? Math.round(info.asset.size / 1024 / 1024) : 0
  const busy = view.kind === 'downloading' || view.kind === 'starting'

  return (
    <div className="upd-toast" role="status" aria-live="polite">
      <div className="upd-head">
        <strong>새 버전 {info.version}</strong>
        <span className="muted">지금 {info.current}</span>
        {!busy && (
          <button className="icon-btn upd-close" aria-label="알림 닫기" title="다음에 켤 때 다시 알려 드립니다" onClick={() => setHidden(true)}>
            ×
          </button>
        )}
      </div>

      {view.kind === 'available' && (
        <>
          <p className="upd-msg">설치해도 학생 자료와 설정은 그대로 남습니다.{mb ? ` 설치 파일 ${mb}MB.` : ''}</p>
          <div className="upd-acts">
            <button className="btn primary" onClick={() => void install()}>
              지금 설치
            </button>
            <button className="btn ghost" onClick={() => void window.api.openUpdateNotes()}>
              바뀐 점
            </button>
          </div>
        </>
      )}

      {view.kind === 'downloading' && (
        <>
          <p className="upd-msg">설치 파일을 받는 중… {view.pct}%</p>
          <div className="upd-bar" role="progressbar" aria-valuenow={view.pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${view.pct}%` }} />
          </div>
          <div className="upd-acts">
            <button className="btn ghost" onClick={() => void window.api.cancelUpdate()}>
              멈추기
            </button>
          </div>
        </>
      )}

      {view.kind === 'starting' && <p className="upd-msg">확인을 마쳤습니다. 설치 프로그램을 여는 중이며 앱은 곧 닫힙니다.</p>}

      {view.kind === 'error' && (
        <>
          <p className="upd-msg warn-text">{view.message}</p>
          <div className="upd-acts">
            <button className="btn primary" onClick={() => void install()}>
              다시 시도
            </button>
            <button className="btn ghost" onClick={() => void window.api.openUpdateNotes()}>
              브라우저로 받기
            </button>
          </div>
        </>
      )}
    </div>
  )
}
