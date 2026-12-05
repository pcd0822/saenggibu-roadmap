// 화면 잠금: 설정한 시간 동안 입력이 없거나 Ctrl+L 을 누르면 학생 자료를 가린다.
// PIN 을 정해 두면 PIN 으로만 풀린다. 잠그면 열려 있던 설정 창도 닫는다(잠금 화면이 맨 위에 오도록).
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'

export function ScreenLock(): React.JSX.Element | null {
  const { settings, openSettings } = useApp()
  const [locked, setLocked] = useState(false)
  const [hasPin, setHasPin] = useState(false)
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const minutes = settings?.lockMinutes ?? 0

  useEffect(() => {
    const lock = (): void => {
      openSettings(false)
      void window.api.hasPin().then(setHasPin)
      setPin('')
      setErr('')
      setLocked(true)
    }
    const reset = (): void => {
      clearTimeout(timer.current)
      if (minutes > 0) timer.current = setTimeout(lock, minutes * 60_000)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) {
        e.preventDefault()
        lock()
      }
    }
    const evs = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'] as const
    evs.forEach((ev) => window.addEventListener(ev, reset, { passive: true }))
    window.addEventListener('keydown', onKey)
    reset()
    return () => {
      clearTimeout(timer.current)
      evs.forEach((ev) => window.removeEventListener(ev, reset))
      window.removeEventListener('keydown', onKey)
    }
  }, [minutes, openSettings])

  if (!locked) return null
  const unlock = async (): Promise<void> => {
    if (!hasPin || (await window.api.verifyPin(pin))) {
      setLocked(false)
      return
    }
    setErr('PIN 이 맞지 않습니다.')
    setPin('')
  }
  return (
    <div className="lock" role="dialog" aria-modal="true" aria-label="화면 잠금">
      <form
        className="lock-box"
        onSubmit={(e) => {
          e.preventDefault()
          void unlock()
        }}
      >
        <h2>화면을 잠갔습니다</h2>
        <p className="muted">학생 자료를 가렸습니다. {hasPin ? 'PIN 을 넣어 푸세요.' : '자리에 돌아오셨으면 푸세요.'}</p>
        {hasPin && <input className="field pin" type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} aria-label="PIN" />}
        {err && <p className="lock-err" role="alert">{err}</p>}
        <button className="btn primary" autoFocus={!hasPin}>
          잠금 풀기
        </button>
      </form>
    </div>
  )
}
