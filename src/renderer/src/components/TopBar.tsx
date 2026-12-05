import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'
import { ALL_TERMS, STEPS, termLabel, type Step } from '@shared/types'

// 연구용 기록: 단계별 소요 시간. 학생 식별 정보 없이 세션 ID·단계·시각만 남긴다.
const sessionId = Math.random().toString(36).slice(2, 10)

export function TopBar(): React.JSX.Element {
  const { step, setStep, asOf, setAsOf, detail, panelOpen, togglePanel, openEditor } = useApp()
  const started = useRef<{ step: Step; at: number }>({ step, at: Date.now() })
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const prev = started.current
    if (prev.step !== step) {
      void window.api.recordTiming(sessionId, prev.step, new Date(prev.at).toISOString(), new Date().toISOString())
      started.current = { step, at: Date.now() }
    }
  }, [step])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const sec = Math.max(0, Math.floor((now - started.current.at) / 1000))
  const elapsed = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
  const last = detail?.student.lastTermIndex ?? 6

  return (
    <header className="topbar">
      <div className="topbar-row">
        <div className="who">
          {detail ? (
            <>
              <h1>{detail.student.alias}</h1>
              <span className="who-career">{detail.student.hopeCareer}</span>
            </>
          ) : (
            <h1>학생 없음</h1>
          )}
        </div>
        <label className="asof">
          <span>기준 시점</span>
          <select value={asOf} onChange={(e) => void setAsOf(Number(e.target.value))} disabled={!detail}>
            {ALL_TERMS.map((t) => (
              <option key={t} value={t} disabled={t > Math.max(last, 1)}>
                {termLabel(t)}까지{t > last ? ' (기록 없음)' : ''}
              </option>
            ))}
          </select>
        </label>
        {detail && (
          <button className="btn ghost" onClick={() => openEditor({ kind: 'edit', id: detail.student.id })} title="기록·성적·이수 과목 고치기">
            학생 자료 고치기
          </button>
        )}
        <button
          className="btn ghost"
          aria-pressed={panelOpen}
          onClick={() => togglePanel()}
          title="근거 보기 패널 열고 닫기"
        >
          근거 보기
        </button>
      </div>
      <nav className="steps" aria-label="상담 단계">
        <ol>
          {STEPS.map((s, i) => (
            <li key={s.key}>
              <button
                className={'step' + (s.key === step ? ' current' : '')}
                aria-current={s.key === step ? 'step' : undefined}
                onClick={() => setStep(s.key)}
                title={`Ctrl+${i + 1}`}
              >
                <span className="step-no">{i + 1}</span>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
        <span className="elapsed" title="이 단계에 머문 시간(연구 기록용, 학생 정보 없이 저장)">
          이 단계 {elapsed}
        </span>
      </nav>
    </header>
  )
}
