// 설정 › 자료 관리: 화면 잠금 PIN, 연구용 단계별 소요 시간, 암호 백업·복원, 모든 자료 지우기.
import { useEffect, useState } from 'react'
import { useApp } from '../store'
import { ipcErr } from '../docInput'

const STEP_LABEL: Record<string, string> = { diagnose: '진단', analyze: '분석', counsel: '상담', content: '콘텐츠' }
const mmss = (s: number): string => `${Math.floor(s / 60)}분 ${Math.round(s % 60)}초`

export function DataSettings(): React.JSX.Element {
  const { notify } = useApp()
  const [hasPin, setHasPin] = useState(false)
  const [pin, setPin] = useState('')
  const [sum, setSum] = useState<Awaited<ReturnType<typeof window.api.timingSummary>> | null>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [rpw, setRpw] = useState('')
  const [wipe, setWipe] = useState('')

  useEffect(() => {
    void window.api.hasPin().then(setHasPin)
    void window.api.timingSummary().then(setSum)
  }, [])
  const run = async (f: () => Promise<void>): Promise<void> => {
    try {
      await f()
    } catch (e) {
      notify(ipcErr(e))
    }
  }

  return (
    <>
      <section className="setting">
        <h3>화면 잠금 PIN</h3>
        <p className="hint">잠금은 위의 '화면 잠금(분)'이 지나거나 Ctrl+L 을 누르면 걸립니다. PIN 을 정하면 PIN 으로만 풀립니다. PIN 은 해시로만 저장합니다.</p>
        <div className="row">
          <input className="field pin" type="password" inputMode="numeric" placeholder="숫자 4~8자리" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} aria-label="새 PIN" />
          <button className="btn" disabled={pin.length < 4} onClick={() => void run(async () => { await window.api.setPin(pin); setPin(''); setHasPin(true); notify('PIN 을 정했습니다.') })}>
            {hasPin ? 'PIN 바꾸기' : 'PIN 정하기'}
          </button>
          {hasPin && (
            <button className="btn ghost" onClick={() => void run(async () => { await window.api.setPin(null); setHasPin(false); notify('PIN 을 지웠습니다.') })}>
              PIN 지우기
            </button>
          )}
        </div>
      </section>

      <section className="setting">
        <h3>연구 기록: 단계별 소요 시간</h3>
        <p className="hint">진단·분석·상담·콘텐츠 단계에 머문 시간만 남깁니다(학생 정보 없음). 연구 분석용 CSV 로 저장할 수 있습니다.</p>
        {sum && (
          <table className="table compact">
            <thead>
              <tr>
                <th>단계</th>
                <th className="num">기록 수</th>
                <th className="num">평균</th>
                <th className="num">중앙값</th>
              </tr>
            </thead>
            <tbody>
              {sum.steps.map((s) => (
                <tr key={s.step}>
                  <td>{STEP_LABEL[s.step]}</td>
                  <td className="num">{s.n}</td>
                  <td className="num">{s.n ? mmss(s.mean) : '–'}</td>
                  <td className="num">{s.n ? mmss(s.median) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="row">
          <span className="muted small-note">세션 {sum?.sessions ?? 0}개</span>
          <span className="spacer" />
          <button className="btn" onClick={() => void run(async () => { const r = await window.api.exportTimings(); if (r) notify('CSV 로 저장했습니다.', { label: '폴더 열기', run: () => void window.api.revealFile(r.path) }) })}>
            CSV 로 저장
          </button>
        </div>
      </section>

      <section className="setting">
        <h3>암호 백업과 되살리기</h3>
        <p className="hint">학생 자료·분석·상담 일지·설정을 암호를 걸어 한 파일(.srbak)로 저장합니다. API 키는 넣지 않습니다. 실명은 이 PC 계정으로 한 번 더 잠겨 있어 다른 PC 에서 되살리면 보이지 않습니다. 암호를 잊으면 되살릴 수 없습니다.</p>
        <div className="row">
          <input className="field" type="password" placeholder="백업 암호(8자 이상)" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="백업 암호" />
          <input className="field" type="password" placeholder="암호 한 번 더" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-label="백업 암호 확인" />
          <button
            className="btn"
            disabled={pw.length < 8 || pw !== pw2}
            onClick={() => void run(async () => { const r = await window.api.backup(pw); if (r) { setPw(''); setPw2(''); notify('암호 백업을 저장했습니다.', { label: '폴더 열기', run: () => void window.api.revealFile(r.path) }) } })}
          >
            백업 저장
          </button>
        </div>
        {pw2 && pw !== pw2 && <p className="hint warn-text">두 암호가 다릅니다.</p>}
        <div className="row">
          <input className="field" type="password" placeholder="되살릴 백업의 암호" value={rpw} onChange={(e) => setRpw(e.target.value)} aria-label="되살릴 백업 암호" />
          <button
            className="btn"
            disabled={!rpw}
            onClick={() => {
              if (!window.confirm('지금 자료를 백업 내용으로 바꿉니다. 앱이 다시 켜집니다. 계속할까요?')) return
              void run(async () => { await window.api.restore(rpw) })
            }}
          >
            백업에서 되살리기
          </button>
        </div>
      </section>

      <section className="setting danger-zone">
        <h3>모든 자료 지우기</h3>
        <p className="hint">학생 자료, 분석, 상담 일지, 입결 확인, 설정, 저장한 API 키를 이 PC 에서 모두 지웁니다. 자료 폴더의 파일과 저장해 둔 PDF·PPTX 는 건드리지 않습니다. 되돌릴 수 없으니 먼저 백업하세요.</p>
        <div className="row">
          <input className="field" placeholder="모두 지우기" value={wipe} onChange={(e) => setWipe(e.target.value)} aria-label="확인 문구" />
          <button className="btn danger" disabled={wipe !== '모두 지우기'} onClick={() => void run(async () => { await window.api.wipeAll(wipe) })}>
            지우고 다시 켜기
          </button>
        </div>
        <p className="hint">확인 칸에 '모두 지우기'를 그대로 적어야 단추가 켜집니다.</p>
      </section>
    </>
  )
}
