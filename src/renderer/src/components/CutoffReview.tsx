// 입결 확인: 자료 폴더의 '입결' 자료에서 뽑은 줄을 교사가 원문과 대조해 확인한다.
// 확인하지 않은 줄은 전형별 위치 계산에서 '미확인'으로만 나온다.
// 규칙으로 못 읽은 쪽은 '건너뛴 자료'로 보이고, AI 가 켜져 있으면 교사가 눌러 AI 로 정리한다(보내기 전 미리 보기).
import { useEffect, useMemo, useState } from 'react'
import type { CutoffRow } from '@core/position'
import { useApp } from '../store'

type Skipped = Awaited<ReturnType<typeof window.api.skippedCutoffs>>
type Preview = Awaited<ReturnType<typeof window.api.previewCutoffAi>>

export function CutoffReview(): React.JSX.Element {
  const { settings, notify, showEvidence, openSettings } = useApp()
  const [rows, setRows] = useState<CutoffRow[]>([])
  const [notes, setNotes] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [only, setOnly] = useState<'all' | 'todo' | 'ai'>('todo')
  const [skipped, setSkipped] = useState<Skipped>([])
  const [preview, setPreview] = useState<Preview>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiMsg, setAiMsg] = useState<string | null>(null)
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [q, setQ] = useState('')
  // 목록이 길어 처음엔 접어 두고, 펼친 상태는 기억한다
  const [open, setOpenState] = useState(() => localStorage.getItem('cutoff-open') === '1')
  const setOpen = (v: boolean): void => {
    localStorage.setItem('cutoff-open', v ? '1' : '0')
    setOpenState(v)
  }
  const [skipTable, setSkipTable] = useState(false)

  const load = async (): Promise<void> => setRows(await window.api.listCutoffs({}))
  useEffect(() => {
    void load()
    void window.api.skippedCutoffs().then(setSkipped)
  }, [])

  const refresh = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.refreshCutoffs()
      setNotes(r.notes)
      setSkipped(r.skipped)
      setAiMsg(null)
      notify(`입결 ${r.added}줄을 새로 뽑았습니다(확인한 ${r.kept}줄은 그대로).`)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const runAi = async (): Promise<void> => {
    setAiBusy(true)
    setAiMsg(null)
    try {
      const r = await window.api.runCutoffAi()
      setPreview(null)
      if (!r.ok) setAiMsg(r.error ?? '정리하지 못했습니다.')
      else {
        notify(`AI 가 ${r.added}줄을 정리했습니다${r.dropped ? `(${r.dropped}줄은 원문과 달라 버림)` : ''}.`)
        const more = [r.failed.length ? `정리하지 못한 쪽: ${r.failed.join(' / ')}` : '', r.left ? `남은 ${r.left}쪽은 한 번 더 누르면 이어서 정리합니다.` : '']
          .filter(Boolean)
          .join(' ')
        setAiMsg(more || null)
        if (r.added) setOnly('ai')
      }
      setSkipped(await window.api.skippedCutoffs())
      await load()
    } finally {
      setAiBusy(false)
    }
  }
  const startAi = async (): Promise<void> => {
    if (settings?.showSendPreview) {
      const p = await window.api.previewCutoffAi()
      if (!p) return notify('정리할 쪽을 다시 읽지 못했습니다. 입결 자료에서 뽑기를 다시 누르세요.')
      setPreview(p)
    } else await runAi()
  }
  const aiOff = !settings || settings.aiProvider === 'none'

  const shown = useMemo(() => {
    const f = q.trim()
    return rows.filter(
      (r) => (only === 'all' || (only === 'ai' ? r.method === 'ai' : !r.verified)) && (!f || r.university.includes(f) || r.department.includes(f) || r.track.includes(f))
    )
  }, [rows, only, q])
  const todo = rows.filter((r) => !r.verified).length
  const aiCount = rows.filter((r) => r.method === 'ai').length

  const patch = async (r: CutoffRow, p: Partial<CutoffRow>): Promise<void> => {
    try {
      await window.api.updateCutoff(r.id, p)
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    }
  }
  const num = (v: string): number | null => (v.trim() === '' ? null : Number(v))

  const openSource = async (r: CutoffRow): Promise<void> => {
    const hits = await window.api.searchDocs(`${r.university} ${r.department}`)
    const h = hits.find((x) => r.source?.startsWith(x.relPath)) ?? hits[0]
    if (!h) return notify('원문에서 찾지 못했습니다. 자료 파일을 직접 열어 확인하세요.')
    const c = await window.api.readChunk(h.chunkId)
    if (c)
      showEvidence({
        kind: 'doc',
        title: `${r.university} ${r.department} 원문`,
        body: c.body,
        source: c.relPath + (c.page ? ' ' + c.page : '')
      })
  }

  return (
    <section className="block cutoff-review">
      <div className="block-head">
        <button className="cut-toggle" aria-expanded={open} aria-controls="cutoff-body" disabled={!rows.length && !skipped.length} onClick={() => setOpen(!open)}>
          <span className="cut-caret" aria-hidden="true">
            ▸
          </span>
          <h2 className="block-title">입결 확인</h2>
        </button>
        <span className="muted small-note">
          {rows.length || skipped.length
            ? `${rows.length.toLocaleString()}줄 · 확인 전 ${todo.toLocaleString()}${skipped.length ? ` · 읽지 못한 자료 ${skipped.length}쪽` : ''}. 확인한 줄만 전형별 위치 계산에 쓰입니다.`
            : '아직 뽑은 입결이 없습니다.'}
        </span>
        <button className="btn" disabled={!settings?.referenceFolder || busy} onClick={() => void refresh()}>
          {busy ? '뽑는 중' : '입결 자료에서 뽑기'}
        </button>
      </div>
      {open && (rows.length > 0 || skipped.length > 0) && (
        <div id="cutoff-body" className="cut-body">
          {notes.length > 0 && (
            <ul className="notes cut-notes">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          {skipped.length > 0 && (
            <div className="cut-skip">
              <div className="cut-skip-head">
                <strong>규칙으로 읽지 못한 자료 {skipped.length}쪽</strong>
                <span className="spacer" />
                {aiOff ? (
                  <>
                    <span className="muted small-note">설정에서 AI 를 켜면 정리할 수 있습니다.</span>
                    <button className="btn ghost" onClick={() => openSettings(true)}>
                      AI 설정
                    </button>
                  </>
                ) : aiBusy ? (
                  <button className="btn" onClick={() => void window.api.cancelCutoffAi()}>
                    멈추기
                  </button>
                ) : (
                  <button className="btn" disabled={!!preview} onClick={() => void startAi()}>
                    AI로 정리 ({Math.min(skipped.length, 12)}쪽)
                  </button>
                )}
              </div>
              <button className="link-btn small" aria-expanded={skipTable} onClick={() => setSkipTable(!skipTable)}>
                {skipTable ? '목록 접기' : '목록 보기'}
              </button>
              {skipTable && (
                <div className="table-wrap cut-skip-table">
                  <table className="edit-table">
                    <thead>
                      <tr>
                        <th>파일</th>
                        <th>쪽</th>
                        <th>까닭</th>
                      </tr>
                    </thead>
                    <tbody>
                      {skipped.map((s) => (
                        <tr key={`${s.docId}-${s.page}`}>
                          <td className="cut-skip-file" title={s.file}>
                            {s.file.split('/').pop()}
                          </td>
                          <td className="nowrap">{s.page ?? ''}</td>
                          <td className="muted">{s.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="muted small-note">
                AI 가 정리한 줄은 숫자와 이름이 원문에 있는지 앱이 다시 대조하고, '평균·최저' 열을 컷으로 맞춘 줄은 버립니다. 모두 확인 전 상태로 들어갑니다.
              </p>
            </div>
          )}
          {aiMsg && <p className="error-line">{aiMsg}</p>}
          {preview && (
            <div className="send-preview">
              <h4>
                보낼 내용 미리 보기 ({preview.provider}, {preview.model}) · {preview.parts}쪽{preview.total > preview.parts ? ` (전체 ${preview.total}쪽 중)` : ''}
              </h4>
              <p className="muted small-note">
                쪽마다 따로 보냅니다. 가린 개인정보: {preview.replaced.length ? preview.replaced.map((r) => `${r.token}(${r.kind})`).join(', ') : '없음'}
              </p>
              <pre className="outgoing">{preview.user}</pre>
              <div className="row">
                <span className="spacer" />
                <button className="btn ghost" onClick={() => setPreview(null)} disabled={aiBusy}>
                  취소
                </button>
                {aiBusy ? (
                  <button className="btn" onClick={() => void window.api.cancelCutoffAi()}>
                    멈추기
                  </button>
                ) : (
                  <button className="btn primary" onClick={() => void runAi()}>
                    보내기
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="row toolbar">
            <div className="seg" role="radiogroup" aria-label="보기">
              <button role="radio" aria-checked={only === 'todo'} className={only === 'todo' ? 'on' : ''} onClick={() => setOnly('todo')}>
                확인 전 {todo}
              </button>
              <button role="radio" aria-checked={only === 'all'} className={only === 'all' ? 'on' : ''} onClick={() => setOnly('all')}>
                모두 {rows.length}
              </button>
              <button role="radio" aria-checked={only === 'ai'} className={only === 'ai' ? 'on' : ''} onClick={() => setOnly('ai')}>
                AI가 정리한 줄 {aiCount}
              </button>
            </div>
            <input className="field" placeholder="대학·학과·전형 거르기" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="spacer" />
            <button
              className="btn primary"
              disabled={!sel.size}
              onClick={async () => {
                await window.api.verifyCutoffs([...sel], true)
                setSel(new Set())
                notify(`${sel.size}줄을 확인했습니다.`)
                await load()
              }}
            >
              고른 {sel.size}줄 확인
            </button>
          </div>
          <div className="table-wrap cut-scroll">
            <table className="edit-table cutoffs">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="보이는 줄 모두 고르기"
                      checked={shown.length > 0 && shown.every((r) => sel.has(r.id))}
                      onChange={(e) => setSel(e.target.checked ? new Set(shown.map((r) => r.id)) : new Set())}
                    />
                  </th>
                  <th>연도</th>
                  <th>대학</th>
                  <th>학과</th>
                  <th>전형</th>
                  <th className="num">50% 컷</th>
                  <th className="num">70% 컷</th>
                  <th>읽은 방법</th>
                  <th>원문</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className={r.verified ? 'verified' : undefined}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${r.university} ${r.department} 고르기`}
                        checked={sel.has(r.id)}
                        onChange={(e) =>
                          setSel((s) => {
                            const n = new Set(s)
                            if (e.target.checked) n.add(r.id)
                            else n.delete(r.id)
                            return n
                          })
                        }
                      />
                    </td>
                    <td className="num">{r.year}</td>
                    <td>
                      <input defaultValue={r.university} onBlur={(e) => e.target.value !== r.university && void patch(r, { university: e.target.value })} aria-label="대학" />
                    </td>
                    <td>
                      <input defaultValue={r.department} onBlur={(e) => e.target.value !== r.department && void patch(r, { department: e.target.value })} aria-label="학과" />
                    </td>
                    <td>
                      <input defaultValue={r.track} onBlur={(e) => e.target.value !== r.track && void patch(r, { track: e.target.value })} aria-label="전형" />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step={0.01}
                        min={1}
                        max={9}
                        defaultValue={r.cut50 ?? ''}
                        onBlur={(e) => num(e.target.value) !== r.cut50 && void patch(r, { cut50: num(e.target.value) })}
                        aria-label="50% 컷"
                      />
                    </td>
                    <td className="num">
                      <input
                        type="number"
                        step={0.01}
                        min={1}
                        max={9}
                        defaultValue={r.cut70 ?? ''}
                        onBlur={(e) => num(e.target.value) !== r.cut70 && void patch(r, { cut70: num(e.target.value) })}
                        aria-label="70% 컷"
                      />
                    </td>
                    <td title={r.sourceLabel ? `컷으로 읽은 원문 열: ${r.sourceLabel}` : undefined}>
                      {r.method === 'ai' ? <span className="chip cut-ai">AI</span> : <span className="muted">규칙</span>}
                    </td>
                    <td>
                      <button className="link-btn small" onClick={() => void openSource(r)} title={r.source ?? ''}>
                        {r.source ? '보기' : '없음'}
                      </button>
                    </td>
                    <td>
                      <button className={'status-btn' + (r.verified ? ' on' : '')} onClick={() => void patch(r, { verified: !r.verified })}>
                        {r.verified ? '확인함' : '확인 전'}
                      </button>
                    </td>
                  </tr>
                ))}
                {!shown.length && (
                  <tr>
                    <td colSpan={10} className="muted empty-cell">
                      {rows.length ? (only === 'ai' ? 'AI 가 정리한 줄이 없습니다.' : '모두 확인했습니다.') : "아직 뽑은 입결이 없습니다. '입결 자료에서 뽑기'를 누르세요."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
