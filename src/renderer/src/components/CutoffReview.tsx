// 입결 확인: 자료 폴더의 '입결' 자료에서 뽑은 줄을 교사가 원문과 대조해 확인한다.
// 확인하지 않은 줄은 전형별 위치 계산에서 '미확인'으로만 나온다.
import { useEffect, useMemo, useState } from 'react'
import type { CutoffRow } from '@core/position'
import { useApp } from '../store'

export function CutoffReview(): React.JSX.Element {
  const { settings, notify, showEvidence } = useApp()
  const [rows, setRows] = useState<CutoffRow[]>([])
  const [notes, setNotes] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [only, setOnly] = useState<'all' | 'todo'>('todo')
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [q, setQ] = useState('')

  const load = async (): Promise<void> => setRows(await window.api.listCutoffs({}))
  useEffect(() => {
    void load()
  }, [])

  const refresh = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.refreshCutoffs()
      setNotes(r.notes)
      notify(`입결 ${r.added}줄을 새로 뽑았습니다(확인한 ${r.kept}줄은 그대로).`)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const shown = useMemo(() => {
    const f = q.trim()
    return rows.filter((r) => (only === 'all' || !r.verified) && (!f || r.university.includes(f) || r.department.includes(f) || r.track.includes(f)))
  }, [rows, only, q])
  const todo = rows.filter((r) => !r.verified).length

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
    if (c) showEvidence({ kind: 'doc', title: `${r.university} ${r.department} 원문`, body: c.body, source: c.relPath + (c.page ? ' ' + c.page : '') })
  }

  return (
    <section className="block cutoff-review">
      <div className="block-head">
        <h2 className="block-title">입결 확인</h2>
        <span className="muted small-note">
          {rows.length}줄 가운데 확인 전 {todo}줄. 확인한 줄만 전형별 위치 계산에 쓰입니다.
        </span>
        <button className="btn" disabled={!settings?.referenceFolder || busy} onClick={() => void refresh()}>
          {busy ? '뽑는 중' : '입결 자료에서 뽑기'}
        </button>
      </div>
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <div className="row toolbar">
        <div className="seg" role="radiogroup" aria-label="보기">
          <button role="radio" aria-checked={only === 'todo'} className={only === 'todo' ? 'on' : ''} onClick={() => setOnly('todo')}>
            확인 전 {todo}
          </button>
          <button role="radio" aria-checked={only === 'all'} className={only === 'all' ? 'on' : ''} onClick={() => setOnly('all')}>
            모두 {rows.length}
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
      <div className="table-wrap">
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
              <th>원문</th>
              <th>상태</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className={r.verified ? 'verified' : undefined}>
                <td>
                  <input type="checkbox" aria-label={`${r.university} ${r.department} 고르기`} checked={sel.has(r.id)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n })} />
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
                  <input type="number" step={0.01} min={1} max={9} defaultValue={r.cut50 ?? ''} onBlur={(e) => num(e.target.value) !== r.cut50 && void patch(r, { cut50: num(e.target.value) })} aria-label="50% 컷" />
                </td>
                <td className="num">
                  <input type="number" step={0.01} min={1} max={9} defaultValue={r.cut70 ?? ''} onBlur={(e) => num(e.target.value) !== r.cut70 && void patch(r, { cut70: num(e.target.value) })} aria-label="70% 컷" />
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
                <td colSpan={9} className="muted empty-cell">
                  {rows.length ? '모두 확인했습니다.' : "아직 뽑은 입결이 없습니다. '입결 자료에서 뽑기'를 누르세요."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
