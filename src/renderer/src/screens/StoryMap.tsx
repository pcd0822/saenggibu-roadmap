// 기록 연결도: 가로 학기 6칸 × 세로 영역 5줄. 나이스 기재란처럼 괘선 격자 위에 기록 조각을 놓고,
// 연결은 조각 사이 직각 꺾은선으로 그린다. 기본은 규칙 분석(공통 낱말), AI 분석을 돌리면 바꿔 볼 수 있다.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../store'
import { ALL_TERMS, AREAS, AREA_LABEL, termLabel, type RecordRow } from '@shared/types'
import { analyzeStory, type Link, type LinkKind } from '@core/storyline'
import { AiAnalysisBar } from '../components/AiAnalysisBar'

const KIND_CLS: Record<LinkKind, string> = { 주제심화: 'deep', 동기탐구: 'motive', 교과융합: 'fuse', 진로일관: 'career', 역량반복: 'repeat' }
const KIND_LABEL: Record<LinkKind, string> = { 주제심화: '주제 심화', 동기탐구: '동기에서 탐구로', 교과융합: '교과 융합', 진로일관: '진로 일관성', 역량반복: '역량 반복' }

interface Seg {
  link: Link
  d: string
}

export function StoryMap(): React.JSX.Element | null {
  const { detail, asOf, showEvidence, analysis } = useApp()
  const [source, setSource] = useState<'rule' | 'ai'>('rule')
  const [focus, setFocus] = useState<number | null>(null)
  const [hidden, setHidden] = useState<Set<LinkKind>>(new Set())
  const gridRef = useRef<HTMLDivElement>(null)
  const [segs, setSegs] = useState<Seg[]>([])
  const [size, setSize] = useState({ w: 0, h: 0 })

  const rule = useMemo(() => (detail ? analyzeStory(detail.records, detail.student.hopeCareer) : null), [detail])
  const ai = analysis?.ai
  const aiUsable = !!ai && !!detail && ai.links.every((l) => detail.records.some((r) => r.id === l.from) && detail.records.some((r) => r.id === l.to))
  const useAi = source === 'ai' && aiUsable
  const links = useMemo(() => (useAi ? ai!.links : (rule?.links ?? [])).filter((l) => !hidden.has(l.kind)), [useAi, ai, rule, hidden])
  const touched = useMemo(() => new Set(links.flatMap((l) => [l.from, l.to])), [links])

  // 선택 고정: 누른 카드와 바로 이어진 카드만 선명하게. 선택이 없을 때만 마우스 올리기로 미리 본다.
  const [selected, setSelected] = useState<number | null>(null)
  const active = selected ?? focus
  const near = useMemo(
    () => new Set(active == null ? [] : links.flatMap((l) => (l.from === active ? [l.to] : l.to === active ? [l.from] : []))),
    [links, active]
  )
  const studentId = detail?.student.id
  useEffect(() => setSelected(null), [studentId, asOf, source])
  useEffect(() => {
    if (selected == null) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  // 조각 위치를 재서 꺾은선을 만든다(창 크기가 바뀌면 다시)
  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    const draw = (): void => {
      const box = grid.getBoundingClientRect()
      const rect = (id: number): DOMRect | undefined => grid.querySelector<HTMLElement>(`[data-rid="${id}"]`)?.getBoundingClientRect()
      const out: Seg[] = []
      const lanes = new Map<number, number>() // 같은 칸 경계에서 겹치지 않게 살짝 비킨다
      for (const l of links) {
        const a = rect(l.from)
        const b = rect(l.to)
        if (!a || !b) continue
        const ax = a.left - box.left
        const ay = a.top - box.top
        const bx = b.left - box.left
        const by = b.top - box.top
        let d: string
        if (Math.abs(ax - bx) < 4) {
          // 같은 학기(세로): 왼쪽 가장자리에서 빠져나와 돌아 들어간다
          const x = ax + 3
          const y1 = ay + a.height / 2
          const y2 = by + b.height / 2
          d = `M${x} ${y1} H${x - 8} V${y2} H${x}`
        } else {
          const x1 = ax + a.width
          const y1 = ay + a.height / 2
          const x2 = bx
          const y2 = by + b.height / 2
          const k = Math.round(x2)
          const lane = lanes.get(k) ?? 0
          lanes.set(k, lane + 1)
          const mid = x2 - 6 - (lane % 4) * 3
          d = `M${x1} ${y1} H${mid} V${y2} H${x2 - 1}`
        }
        out.push({ link: l, d })
      }
      setSegs(out)
      setSize({ w: grid.scrollWidth, h: grid.scrollHeight })
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(grid)
    return () => ro.disconnect()
  }, [links, detail])

  if (!detail || !rule) return null
  const { records } = detail
  const byId = new Map(records.map((r) => [r.id, r]))
  const m = rule.metrics
  const isolated = records.filter((r) => !touched.has(r.id)).length
  const recTitle = (r: RecordRow): string => `${termLabel(r.termIndex)} ${AREA_LABEL[r.area]}${r.subject ? ` (${r.subject})` : ''}`

  const openLink = (l: Link): void => {
    const a = byId.get(l.from)!
    const b = byId.get(l.to)!
    showEvidence({
      kind: 'link',
      title: `${KIND_LABEL[l.kind]} (확신 ${l.confidence})`,
      body: `${useAi ? 'AI 분석' : '규칙 분석'} 근거: ${l.evidence}. 원문을 읽고 실제로 이어지는지 판단하세요.`,
      source: null,
      parts: [
        { title: '앞 기록 · ' + recTitle(a), body: a.text, source: a.sourceRef },
        { title: '뒤 기록 · ' + recTitle(b), body: b.text, source: b.sourceRef }
      ]
    })
  }
  const kinds = Object.keys(KIND_CLS) as LinkKind[]
  const lit = (l: Link): boolean => active == null || l.from === active || l.to === active
  const linkCls = (l: Link): string => (lit(l) ? (active != null ? ' lit' : '') : selected != null ? ' faint' : ' dim')
  const pieceCls = (id: number): string => {
    if (selected != null) return id === selected ? ' sel' : near.has(id) ? ' near' : ' faded'
    return focus === id ? ' focus' : ''
  }
  const pick = (r: RecordRow): void => {
    if (selected === r.id) {
      setSelected(null)
      return
    }
    setSelected(r.id)
    showEvidence({ kind: 'record', title: recTitle(r), body: r.text, source: r.sourceRef })
  }
  const selRec = selected != null ? byId.get(selected) : undefined

  return (
    <section className="block storymap-wrap">
      <div className="block-head">
        <h2 className="block-title">기록 연결도</h2>
        <div className="seg" role="radiogroup" aria-label="분석 출처">
          <button role="radio" aria-checked={!useAi} className={!useAi ? 'on' : ''} onClick={() => setSource('rule')}>
            규칙 분석
          </button>
          <button role="radio" aria-checked={useAi} className={useAi ? 'on' : ''} disabled={!aiUsable} onClick={() => setSource('ai')} title={aiUsable ? '' : ai ? '기준 시점이 달라 지금 기록과 맞지 않습니다' : 'AI 분석을 아직 돌리지 않았습니다'}>
            AI 분석
          </button>
        </div>
      </div>

      <dl className="metrics">
        <div><dt>연결</dt><dd className="num">{links.length}</dd></div>
        <div><dt>고립 기록</dt><dd className="num">{isolated}<small> / {records.length}건</small></dd></div>
        <div><dt>진로 낱말이 든 기록</dt><dd className="num">{Math.round(m.careerRate * 100)}%</dd></div>
        <div><dt>가장 긴 연결 사슬</dt><dd className="num">{m.longestChain}<small>건</small></dd></div>
      </dl>
      <p className="note">
        {useAi
          ? `AI 분석(${ai!.meta.model}, ${ai!.meta.at.slice(0, 10)}): 원문에 없는 인용 등으로 ${ai!.meta.dropped}개를 뺐습니다.`
          : '규칙 분석: 학기가 이어지는 기록 사이의 공통 낱말과 진로 낱말로 찾은 후보입니다. 선을 누르면 두 기록 원문을 나란히 봅니다.'}{' '}
        조각을 누르면 그 기록과 바로 이어진 조각만 선명하게 남고(Esc 로 풀기), 마우스만 올리면 연결선을 미리 봅니다.
      </p>

      <div className={'sm-selbar' + (selRec ? ' on' : '')} role="status">
        {selRec ? (
          <>
            <span>
              <b>{recTitle(selRec)}</b> 선택 ·{' '}
              {near.size ? (
                <>
                  바로 이어진 기록 <span className="num">{near.size}</span>건
                </>
              ) : (
                '이어진 기록이 없는 고립 기록입니다'
              )}
            </span>
            <button className="link-btn" onClick={() => setSelected(null)}>
              선택 풀기(Esc)
            </button>
          </>
        ) : (
          <span className="muted">카드를 누르면 그 기록과 바로 이어진 카드만 선명하게 보입니다.</span>
        )}
      </div>
      <div
        className={'storymap' + (selected != null ? ' has-sel' : '')}
        role="grid"
        aria-label="학기와 영역별 기록"
        ref={gridRef}
        onMouseLeave={() => setFocus(null)}
        onClick={(e) => {
          const t = e.target as Element
          if (selected != null && !t.closest('.piece') && !t.closest('.lk-hit')) setSelected(null)
        }}
      >
        <div className="sm-corner" />
        {ALL_TERMS.map((t) => (
          <div key={t} role="columnheader" className={'sm-col-head' + (t > asOf ? ' future' : '')}>
            {termLabel(t)}
            {t === asOf + 1 && <span className="future-label">남은 학기</span>}
          </div>
        ))}
        {AREAS.map((a) => (
          <div key={a} className="sm-row" role="row">
            <div role="rowheader" className="sm-row-head">{AREA_LABEL[a]}</div>
            {ALL_TERMS.map((t) => {
              const recs = records.filter((r) => r.termIndex === t && r.area === a)
              return (
                <div key={t} role="gridcell" className={'sm-cell' + (t > asOf ? ' future' : '')}>
                  {recs.map((r) => (
                    <button
                      key={r.id}
                      data-rid={r.id}
                      className={'piece' + (touched.has(r.id) ? '' : ' iso') + pieceCls(r.id)}
                      onMouseEnter={() => setFocus(r.id)}
                      onFocus={() => setFocus(r.id)}
                      onClick={() => pick(r)}
                      aria-pressed={selected === r.id}
                      aria-label={`${recTitle(r)}${touched.has(r.id) ? '' : ', 연결 없음'}${selected != null && selected !== r.id ? (near.has(r.id) ? ', 선택한 기록과 이어짐' : ', 흐리게') : ''}`}
                    >
                      {r.subject && <span className="piece-subject">{r.subject}</span>}
                      <span className="piece-text">{r.text}</span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        ))}
        <svg className="sm-links" width={size.w} height={size.h} aria-hidden="true">
          <defs>
            <marker id="arr" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0 0L6 3L0 6z" className="arr" />
            </marker>
          </defs>
          {segs.map((s, i) => (
            <g key={i} className={'lk-g' + linkCls(s.link)}>
              <path d={s.d} className="lk-hit" onClick={() => openLink(s.link)}>
                <title>{`${KIND_LABEL[s.link.kind]}: ${s.link.evidence}`}</title>
              </path>
              <path d={s.d} className={'lk ' + KIND_CLS[s.link.kind] + ' c-' + s.link.confidence} markerEnd="url(#arr)" />
            </g>
          ))}
        </svg>
      </div>

      <ul className="legend" aria-label="연결 종류(눌러서 숨기기)">
        {kinds.map((k) => (
          <li key={k}>
            <button className={'legend-btn' + (hidden.has(k) ? ' off' : '')} aria-pressed={!hidden.has(k)} onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n })}>
              <svg width="28" height="8" aria-hidden="true"><path d="M0 4h28" className={'lk ' + KIND_CLS[k]} /></svg>
              {KIND_LABEL[k]}
            </button>
          </li>
        ))}
        <li><span className="piece-iso" aria-hidden="true" />고립 기록</li>
        <li className="muted">선이 굵을수록 확신 높음</li>
      </ul>

      <AiAnalysisBar />
    </section>
  )
}
