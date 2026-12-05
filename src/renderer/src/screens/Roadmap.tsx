// 학기별 로드맵: 기준 시점 뒤 남은 학기마다 활동 항목을 놓는다. 끌어서 옮기거나 ←→ 단추로 옮긴다(키보드로도 가능).
// 학기마다 개수 상한(설정)이 있다. 담을 거리는 탐구 아이디어와 '보완할 점'에서 온다.
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { AREAS, AREA_LABEL, termLabel, type Area } from '@shared/types'
import { suggestInquiries } from '@core/inquiry'
import type { RoadmapItem, RoadmapStatus } from '../../../main/roadmap'
import { useItemViews } from './Competency'

const STATUS: RoadmapStatus[] = ['예정', '진행', '완료', '보류']

export function Roadmap(): React.JSX.Element | null {
  const { detail, asOf, settings, notify, showEvidence } = useApp()
  const [items, setItems] = useState<RoadmapItem[]>([])
  const [drag, setDrag] = useState<number | null>(null)
  const [adding, setAdding] = useState<{ term: number; title: string; area: Area } | null>(null)
  const views = useItemViews()
  const cap = settings?.roadmapCapPerTerm ?? 4

  useEffect(() => {
    if (detail) void window.api.listRoadmap(detail.student.id).then(setItems)
  }, [detail])

  const ideas = useMemo(() => (detail ? suggestInquiries(detail.records, detail.courses, detail.student.hopeCareer, asOf) : []), [detail, asOf])
  if (!detail) return null
  const sid = detail.student.id
  const terms = [1, 2, 3, 4, 5, 6].filter((t) => t > asOf)
  const err = (e: unknown): void => notify(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
  const run = async (p: Promise<RoadmapItem[]>): Promise<void> => {
    try {
      setItems(await p)
    } catch (e) {
      err(e)
    }
  }
  const firstFree = (): number | null => terms.find((t) => items.filter((i) => i.termIndex === t).length < cap) ?? null

  const pool = [
    ...ideas.map((i) => ({ key: 'i' + i.id, title: i.topic, area: '교과세특' as Area, term: i.termIndex, basis: i.steps.join(' / '), linked: i.start ? [i.start.recordId] : [], comp: i.target === '진로' ? '전공에 대한 관심과 이해' : '탐구력', from: '탐구 아이디어' })),
    ...views
      .filter((v) => v.final === '보완')
      .map((v) => ({ key: 'w' + v.item, title: `${v.item} 보완 활동`, area: (v.comp === 'community' ? '자율' : v.comp === 'career' ? '진로' : '교과세특') as Area, term: 0, basis: v.reason, linked: v.evidenceIds.slice(0, 3), comp: v.item, from: '보완할 점' }))
  ].filter((p) => !items.some((i) => i.title === p.title))

  if (!terms.length)
    return (
      <section className="block">
        <h2 className="block-title">학기별 로드맵</h2>
        <p className="muted">기준 시점이 3학년 2학기라 남은 학기가 없습니다. 위에서 기준 시점을 앞당기면 그 뒤 학기에 계획을 세울 수 있습니다.</p>
      </section>
    )

  return (
    <div className="roadmap">
      <section className="block roadmap-board">
        <div className="block-head">
          <h2 className="block-title">학기별 로드맵</h2>
          <span className="muted small-note">
            {termLabel(asOf)} 뒤 남은 {terms.length}학기 · 학기마다 {cap}개까지 · 끌어 옮기거나 ←→ 단추
          </span>
        </div>
        <div className="rm-cols" style={{ gridTemplateColumns: `repeat(${terms.length}, minmax(0, 1fr))` }}>
          {terms.map((t) => {
            const list = items.filter((i) => i.termIndex === t)
            const full = list.length >= cap
            return (
              <div
                key={t}
                className={'rm-col' + (drag != null ? ' drop' : '')}
                onDragOver={(e) => {
                  if (drag != null) e.preventDefault()
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (drag != null) void run(window.api.updateRoadmap(sid, drag, { termIndex: t }))
                  setDrag(null)
                }}
              >
                <h3 className="rm-head">
                  {termLabel(t)} <span className={'num count' + (full ? ' full' : '')}>{list.length}/{cap}</span>
                </h3>
                {list.map((i) => (
                  <article key={i.id} className={'rm-card st-' + i.status} draggable onDragStart={() => setDrag(i.id)} onDragEnd={() => setDrag(null)} aria-label={i.title}>
                    <div className="rm-top">
                      <select value={i.area} onChange={(e) => void run(window.api.updateRoadmap(sid, i.id, { area: e.target.value as Area }))} aria-label="영역">
                        {AREAS.map((a) => (
                          <option key={a} value={a}>
                            {AREA_LABEL[a]}
                          </option>
                        ))}
                      </select>
                      <select className="status" value={i.status} onChange={(e) => void run(window.api.updateRoadmap(sid, i.id, { status: e.target.value as RoadmapStatus }))} aria-label="상태">
                        {STATUS.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <input className="rm-title" defaultValue={i.title} onBlur={(e) => e.target.value.trim() && e.target.value !== i.title && void run(window.api.updateRoadmap(sid, i.id, { title: e.target.value }))} aria-label="활동 이름" />
                    {i.competency && <p className="rm-meta">겨냥: {i.competency}</p>}
                    {i.basis && <p className="rm-basis">{i.basis}</p>}
                    <div className="rm-foot">
                      {i.linkedRecordIds.length > 0 && (
                        <button
                          className="link-btn small"
                          onClick={() => {
                            const recs = detail.records.filter((r) => i.linkedRecordIds.includes(r.id))
                            showEvidence({ kind: 'link', title: `${i.title}의 근거 기록`, body: '이 항목을 세운 바탕이 된 기록입니다.', source: null, parts: recs.map((r) => ({ title: `${termLabel(r.termIndex)} ${AREA_LABEL[r.area]}`, body: r.text, source: r.sourceRef })) })
                          }}
                        >
                          근거 {i.linkedRecordIds.length}
                        </button>
                      )}
                      <span className="spacer" />
                      <button className="icon-btn sm" disabled={t === terms[0]} onClick={() => void run(window.api.updateRoadmap(sid, i.id, { termIndex: t - 1 }))} aria-label="앞 학기로">
                        ←
                      </button>
                      <button className="icon-btn sm" disabled={t === 6} onClick={() => void run(window.api.updateRoadmap(sid, i.id, { termIndex: t + 1 }))} aria-label="뒤 학기로">
                        →
                      </button>
                      <button className="icon-btn sm" onClick={() => void run(window.api.deleteRoadmap(sid, i.id))} aria-label="이 항목 지우기" title="지우기">
                        ×
                      </button>
                    </div>
                  </article>
                ))}
                {adding?.term === t ? (
                  <form
                    className="rm-add"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!adding.title.trim()) return
                      void run(window.api.addRoadmap(sid, { termIndex: t, area: adding.area, title: adding.title, basis: null, linkedRecordIds: [], competency: null, status: '예정' }))
                      setAdding(null)
                    }}
                  >
                    <input autoFocus className="field" placeholder="활동 이름" value={adding.title} onChange={(e) => setAdding({ ...adding, title: e.target.value })} />
                    <div className="row">
                      <select className="field" value={adding.area} onChange={(e) => setAdding({ ...adding, area: e.target.value as Area })} aria-label="영역">
                        {AREAS.map((a) => (
                          <option key={a} value={a}>
                            {AREA_LABEL[a]}
                          </option>
                        ))}
                      </select>
                      <span className="spacer" />
                      <button type="button" className="btn ghost" onClick={() => setAdding(null)}>
                        취소
                      </button>
                      <button className="btn primary">더하기</button>
                    </div>
                  </form>
                ) : (
                  <button className="rm-new" disabled={full} onClick={() => setAdding({ term: t, title: '', area: '교과세특' })}>
                    {full ? '이 학기는 가득 찼습니다' : '+ 직접 더하기'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </section>

      <section className="block">
        <h2 className="block-title">담을 거리</h2>
        {pool.length ? (
          <ul className="pool">
            {pool.map((p) => (
              <li key={p.key}>
                <span className="from">{p.from}</span>
                <span className="ptitle">{p.title}</span>
                <span className="muted">{p.term ? termLabel(p.term) : '학기 미정'}</span>
                <button
                  className="btn"
                  onClick={() => {
                    const term = p.term && terms.includes(p.term) && items.filter((i) => i.termIndex === p.term).length < cap ? p.term : firstFree()
                    if (term == null) return notify('남은 학기가 모두 가득 찼습니다.')
                    void run(window.api.addRoadmap(sid, { termIndex: term, area: p.area, title: p.title, basis: p.basis, linkedRecordIds: p.linked, competency: p.comp, status: '예정' }))
                  }}
                >
                  담기
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">담을 거리를 모두 담았습니다.</p>
        )}
      </section>
    </div>
  )
}
