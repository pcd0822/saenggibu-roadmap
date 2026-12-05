// 자료 관리·점검: 자료 폴더 목록(유형·연도·대학·포함 여부 고치기), 빠진 자료 알림, 검색, 자료에 묻기.
import { useEffect, useMemo, useState } from 'react'
import { DOC_KINDS, type DocKind, type DocRow, type IndexProgress, type SearchHit } from '@shared/types'
import { useApp } from '../store'
import { AskPanel } from '../components/AskPanel'
import { CutoffReview } from '../components/CutoffReview'

const KIND_LABEL: Record<DocKind, string> = { 입결: '입결', 전형: '모집요강·전형', 평가기준: '평가기준·컨설팅', 기재요령: '기재요령', 기타: '기타' }

export function Library(): React.JSX.Element {
  const { settings, updateSettings, notify, showEvidence, refreshSettings } = useApp()
  const [docs, setDocs] = useState<DocRow[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [progress, setProgress] = useState<IndexProgress | null>(null)
  const [filter, setFilter] = useState('')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)

  const load = async (): Promise<void> => {
    const r = await window.api.listDocs()
    setDocs(r.docs)
    setWarnings(r.warnings)
  }

  useEffect(() => {
    void load()
    void window.api.indexProgress().then(setProgress)
    return window.api.onIndexProgress((p) => {
      setProgress(p)
      if (!p.running) {
        void load()
        void refreshSettings()
      }
    })
  }, [])

  const pick = async (): Promise<void> => {
    const dir = await window.api.pickFolder()
    if (!dir) return
    await updateSettings({ referenceFolder: dir })
    await window.api.folderChanged()
    notify('자료 폴더를 읽었습니다')
  }

  const patch = async (d: DocRow, p: Partial<DocRow>): Promise<void> => {
    await window.api.updateDoc(d.id, p)
    await load()
  }

  const search = async (): Promise<void> => setHits(q.trim().length >= 2 ? await window.api.searchDocs(q) : [])

  const openHit = async (h: SearchHit): Promise<void> => {
    const c = await window.api.readChunk(h.chunkId)
    if (c) showEvidence({ kind: 'doc', title: c.relPath, body: c.body, source: c.relPath + (c.page ? ' ' + c.page : '') })
  }

  const shown = useMemo(() => {
    const f = filter.trim()
    return f ? docs.filter((d) => d.relPath.includes(f) || (d.university ?? '').includes(f) || d.kind.includes(f)) : docs
  }, [docs, filter])

  const counts = DOC_KINDS.map((k) => [k, docs.filter((d) => d.kind === k && d.included && !d.error).length] as const)

  return (
    <div className="screen library">
      <header className="lib-head">
        <div>
          <h1>자료 폴더</h1>
          <p className="muted">앱은 이 폴더를 읽기만 합니다. 파일을 넣거나 고치면 몇 초 뒤 저절로 다시 읽습니다.</p>
        </div>
        <div className="row">
          <code className="path">{settings?.referenceFolder ?? '지정하지 않음'}</code>
          <button className="btn" onClick={() => void pick()}>
            {settings?.referenceFolder ? '폴더 바꾸기' : '폴더 고르기'}
          </button>
          <button className="btn" disabled={!settings?.referenceFolder || progress?.running} onClick={() => void window.api.reindex()}>
            다시 읽기
          </button>
        </div>
      </header>

      {progress?.running && (
        <p className="status-line">
          읽는 중 {progress.done}/{progress.total}: {progress.current}
        </p>
      )}
      {progress && !progress.running && progress.total > 0 && (
        <p className="status-line muted">
          마지막 읽기: 새 자료 {progress.added}, 바뀐 자료 {progress.updated}, 빠진 자료 {progress.removed}, 읽기 실패 {progress.failed}
        </p>
      )}

      <section className="block">
        <h2 className="block-title">자료 점검</h2>
        <dl className="facts kinds">
          {counts.map(([k, n]) => (
            <div key={k}>
              <dt>{KIND_LABEL[k]}</dt>
              <dd className={'num' + (n === 0 && k !== '기타' ? ' warn' : '')}>{n}개</dd>
            </div>
          ))}
        </dl>
        {warnings.length > 0 ? (
          <ul className="warn-list">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : (
          docs.length > 0 && <p className="muted">빠진 유형이 없습니다.</p>
        )}
        {!settings?.referenceFolder && <p className="muted">자료 폴더를 고르면 입결·모집요강·기재요령이 있는지 점검합니다.</p>}
      </section>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">자료 목록</h2>
          <input className="filter" type="search" placeholder="파일·대학·유형으로 거르기" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {docs.length === 0 ? (
          <p className="muted">읽은 자료가 없습니다.</p>
        ) : (
          <div className="table-wrap">
            <table className="table compact docs">
              <thead>
                <tr>
                  <th>파일</th>
                  <th>유형</th>
                  <th className="num">연도</th>
                  <th>대학</th>
                  <th className="num">조각</th>
                  <th>포함</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => (
                  <tr key={d.id} className={d.included ? '' : 'excluded'}>
                    <td>
                      <span className="file">{d.relPath}</span>
                      {d.error && <span className="error-line"> 읽기 실패: {d.error}</span>}
                    </td>
                    <td>
                      <select aria-label="유형" value={d.kind} onChange={(e) => void patch(d, { kind: e.target.value as DocKind })}>
                        {DOC_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {KIND_LABEL[k]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="num">
                      <input
                        aria-label="연도"
                        className="year"
                        inputMode="numeric"
                        defaultValue={d.year ?? ''}
                        onBlur={(e) => {
                          const y = Number(e.target.value)
                          void patch(d, { year: e.target.value === '' ? null : y >= 2015 && y <= 2035 ? y : d.year })
                        }}
                      />
                    </td>
                    <td>
                      <input aria-label="대학" className="uni" defaultValue={d.university ?? ''} onBlur={(e) => void patch(d, { university: e.target.value.trim() || null })} />
                    </td>
                    <td className="num">{d.chunks}</td>
                    <td>
                      <input type="checkbox" aria-label="검색에 포함" checked={d.included} onChange={(e) => void patch(d, { included: e.target.checked })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="block">
        <h2 className="block-title">자료 검색</h2>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            void search()
          }}
        >
          <input className="grow" type="search" placeholder="두 글자 이상. 예: 활동우수형 서류" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn">찾기</button>
        </form>
        {hits && (
          <ul className="hits">
            {hits.length === 0 && <li className="muted">찾은 자료가 없습니다.</li>}
            {hits.map((h) => (
              <li key={h.chunkId}>
                <button className="hit" onClick={() => void openHit(h)}>
                  <span className="hit-src">
                    {h.relPath}
                    {h.page ? ' ' + h.page : ''}
                  </span>
                  <span className="hit-snip">{h.snippet}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CutoffReview />
      <section className="block">
        <h2 className="block-title">자료에 묻기</h2>
        <AskPanel withStudent={false} placeholder="예: 2027 학생부종합 활동우수형의 서류 평가 요소는 무엇입니까?" />
      </section>
    </div>
  )
}
