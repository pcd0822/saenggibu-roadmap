// 3개 역량 진단. 세부 항목마다 수준을 규칙 분석(또는 AI)이 제안하고, 교사가 고치면 그 값이 우선한다.
// 고친 기록은 지우지 않고 쌓는다(이력). 역량은 색 세 가지가 아니라 포인트 색 명도·선 모양·직접 쓴 라벨로 구분한다.
import { Fragment, useMemo, useState } from 'react'
import { useApp } from '../store'
import { termLabel, type RecordRow } from '@shared/types'
import { COMPETENCIES, compScore, suggestItems, type Level, type ItemSuggestion } from '@core/competency'
import { currentAssessments } from '../../../main/assess'
import { AiAnalysisBar } from '../components/AiAnalysisBar'

const CLS = { academic: 'c-academic', career: 'c-career', community: 'c-community' } as const
const LEVELS: Level[] = ['강점', '보통', '보완']

export interface ItemView extends ItemSuggestion {
  final: Level
  autoLevel: Level // 교사 판정을 빼면 쓰일 값
  by: '교사' | 'AI' | '규칙'
  teacherNote: string | null
}

/** 화면·상담 카드가 함께 쓰는 최종 판정(교사 > AI > 규칙) */
export function useItemViews(): ItemView[] {
  const { detail, asOf, analysis } = useApp()
  return useMemo(() => {
    if (!detail) return []
    const sug = suggestItems(detail.records, detail.grades, detail.courses, detail.student.hopeCareer, asOf)
    const cur = currentAssessments(analysis?.assessments ?? [], asOf)
    return sug.map((s) => {
      const t = cur.teacher.get(s.item)
      const a = cur.ai.get(s.item)
      const auto = a ? { ...s, autoLevel: a.level, evidenceIds: a.evidenceIds.length ? a.evidenceIds : s.evidenceIds, reason: a.note ?? s.reason } : { ...s, autoLevel: s.level }
      if (t) return { ...auto, final: t.level, by: '교사' as const, teacherNote: t.note }
      return { ...auto, final: auto.autoLevel, by: a ? ('AI' as const) : ('규칙' as const), teacherNote: null }
    })
  }, [detail, asOf, analysis])
}

export function Competency(): React.JSX.Element | null {
  const { detail, asOf, showEvidence, setAssessments, notify, analysis } = useApp()
  const views = useItemViews()
  const [hist, setHist] = useState<string | null>(null)
  const [pending, setPending] = useState<{ item: string; level: Level; note: string } | null>(null)
  if (!detail) return null
  const o = detail.original
  const byId = new Map(detail.records.map((r) => [r.id, r]))
  const appScores = COMPETENCIES.map((c) => compScore(views.filter((v) => v.comp === c.key).map((v) => v.final)))

  // 자동값으로 고르면 되돌리기(바로), 다른 값이면 까닭 입력 줄을 연 뒤 저장
  const pickLevel = async (v: ItemView, level: Level): Promise<void> => {
    if (level === v.final) return setPending(null)
    if (v.by === '교사' && level === autoLevel(v)) {
      setAssessments(await window.api.revertLevel({ studentId: detail.student.id, asOf, item: v.item, level }))
      setPending(null)
      return notify('자동값으로 되돌렸습니다. 이력에 남았습니다.')
    }
    setPending({ item: v.item, level, note: '' })
  }
  const savePending = async (v: ItemView): Promise<void> => {
    if (!pending) return
    setAssessments(await window.api.setLevel({ studentId: detail.student.id, asOf, item: v.item, level: pending.level, note: pending.note.trim() || undefined, evidenceIds: v.evidenceIds }))
    setPending(null)
    notify('판정을 고쳤습니다. 이력에 남았습니다.')
  }

  const showItem = (v: ItemView): void => {
    const recs = v.evidenceIds.map((id) => byId.get(id)).filter((r): r is RecordRow => !!r)
    showEvidence({
      kind: 'link',
      title: `${v.item}: ${v.final} (${v.by})`,
      body: `${v.by === '교사' ? `교사 판정${v.teacherNote ? ` — ${v.teacherNote}` : ''}. 자동값은 ${v.autoLevel}. ` : ''}${v.reason}`,
      source: null,
      parts: recs.map((r) => ({ title: `${termLabel(r.termIndex)} ${r.area}${r.subject ? ` (${r.subject})` : ''}`, body: r.text, source: r.sourceRef }))
    })
  }

  const strengths = views.filter((v) => v.final === '강점')
  const weak = views.filter((v) => v.final === '보완')
  const history = hist ? (analysis?.assessments ?? []).filter((r) => r.item === hist).slice().reverse() : []

  return (
    <div className="competency-screen">
      <div className="split competency">
        <section className="block">
          <h2 className="block-title">3축 비교</h2>
          <Radar original={o ? [o.academic, o.career, o.community] : [null, null, null]} app={appScores} />
          <p className="note">
            실선은 컨설팅 PDF 원본 점수(역량마다 100점 만점, PDF 발급 시점), 점선은 이 앱의 세부 항목 판정을 환산한 값(강점 3·보통 2·보완 1의 평균)입니다. 계산 방법이 달라 두 값을 바로 견주지 않습니다.
          </p>
        </section>
        <section className="block">
          <h2 className="block-title">강점과 보완할 점</h2>
          <h3 className="sub">강점 {strengths.length}</h3>
          <ul className="sw-list">
            {strengths.map((v) => (
              <li key={v.item}>
                <button className="link-btn" onClick={() => showItem(v)}>
                  {v.item}
                </button>
                <span className="muted"> {v.evidenceIds.length ? `근거 기록 ${v.evidenceIds.length}건` : '성적·이수 과목 기준'}</span>
              </li>
            ))}
            {!strengths.length && <li className="muted">없음</li>}
          </ul>
          <h3 className="sub">보완할 점 {weak.length}</h3>
          <ul className="sw-list">
            {weak.map((v) => (
              <li key={v.item}>
                <button className="link-btn" onClick={() => showItem(v)}>
                  {v.item}
                </button>
                <span className="muted"> {v.reason}</span>
              </li>
            ))}
            {!weak.length && <li className="muted">없음</li>}
          </ul>
          <p className="note">상담 카드의 강점·보완할 점에 이 목록이 들어갑니다.</p>
        </section>
      </div>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">세부 항목</h2>
          <span className="muted small-note">{termLabel(asOf)}까지 기준. 수준을 바꾸면 교사 판정으로 남고, 자동값으로 고르면 되돌립니다.</span>
        </div>
        <table className="table items">
          <thead>
            <tr>
              <th>역량</th>
              <th>세부 항목</th>
              <th>수준</th>
              <th>판정</th>
              <th>까닭</th>
              <th className="num">근거</th>
              <th aria-label="이력" />
            </tr>
          </thead>
          <tbody>
            {COMPETENCIES.map((c) =>
              views
                .filter((v) => v.comp === c.key)
                .map((v, i, arr) => (
                  <Fragment key={v.item}>
                  <tr className={v.by === '교사' ? 'by-teacher' : undefined}>
                    {i === 0 && (
                      <th rowSpan={arr.length + (arr.some((x) => x.item === pending?.item) ? 1 : 0)} className={'comp-name ' + CLS[c.key]}>
                        <span className="comp-swatch" aria-hidden="true" />
                        {c.label}
                      </th>
                    )}
                    <td>{v.item}</td>
                    <td>
                      <select className={'level lv-' + (pending?.item === v.item ? pending.level : v.final)} value={pending?.item === v.item ? pending.level : v.final} onChange={(e) => void pickLevel(v, e.target.value as Level)} aria-label={`${v.item} 수준`}>
                        {LEVELS.map((l) => (
                          <option key={l} value={l}>
                            {l}
                            {l === autoLevel(v) && v.by === '교사' ? ' (자동값)' : ''}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="muted">{v.by}</td>
                    <td className="reason">{v.by === '교사' ? (v.teacherNote ?? '교사가 고침') : v.reason}</td>
                    <td className="num">
                      {v.evidenceIds.length ? (
                        <button className="link-btn" onClick={() => showItem(v)}>
                          {v.evidenceIds.length}건
                        </button>
                      ) : (
                        <span className="muted">–</span>
                      )}
                    </td>
                    <td>
                      <button className="link-btn small" onClick={() => setHist(hist === v.item ? null : v.item)} aria-expanded={hist === v.item}>
                        이력
                      </button>
                    </td>
                  </tr>
                  {pending?.item === v.item && (
                    <tr className="pending-row">
                      <td colSpan={6}>
                        <form
                          className="row"
                          onSubmit={(e) => {
                            e.preventDefault()
                            void savePending(v)
                          }}
                        >
                          <span>
                            {v.final} → <b>{pending.level}</b>
                          </span>
                          <input className="field grow" autoFocus placeholder="고친 까닭(선택). 이력에 함께 남습니다." value={pending.note} maxLength={300} onChange={(e) => setPending({ ...pending, note: e.target.value })} />
                          <button type="button" className="btn ghost" onClick={() => setPending(null)}>
                            취소
                          </button>
                          <button className="btn primary">저장</button>
                        </form>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))
            )}
          </tbody>
        </table>
        {hist && (
          <div className="history">
            <h3 className="sub">{hist} 판정 이력</h3>
            {history.length ? (
              <ol>
                {history.map((r) => (
                  <li key={r.id}>
                    <span className="num">{r.createdAt.replace('T', ' ').slice(0, 16)}</span> {termLabel(r.asOf)}까지 · {r.source === 'teacher' ? '교사' : 'AI'} ·{' '}
                    {r.reverted ? '자동값으로 되돌림' : r.level}
                    {r.note && !r.reverted ? ` — ${r.note}` : ''}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">아직 고친 적이 없습니다. 지금 값은 규칙 분석의 자동값입니다.</p>
            )}
          </div>
        )}
      </section>
      <AiAnalysisBar />
    </div>
  )
}

/** 교사 판정이 없을 때의 값(AI 가 있으면 AI, 없으면 규칙) */
function autoLevel(v: ItemView): Level {
  return v.autoLevel
}

function Radar({ original, app }: { original: (number | null)[]; app: (number | null)[] }): React.JSX.Element {
  const S = 340
  const C = S / 2
  const R = 104
  const ang = [-90, 30, 150].map((d) => (d * Math.PI) / 180)
  const pt = (i: number, r: number): [number, number] => [C + r * Math.cos(ang[i]), C + r * Math.sin(ang[i])]
  const ring = (f: number): string => ang.map((_, i) => pt(i, R * f).join(',')).join(' ')
  const poly = (vals: (number | null)[]): string | null => (vals.every((v) => v != null) ? vals.map((v, i) => pt(i, (R * (v as number)) / 100).join(',')).join(' ') : null)
  const po = poly(original)
  const pa = poly(app)
  const labels = ['학업역량', '진로역량', '공동체역량']

  return (
    <svg className="radar" viewBox={`0 0 ${S} ${S}`} role="img" aria-label={'역량 3축: ' + labels.map((l, i) => `${l} 원본 ${original[i] ?? '없음'}, 앱 ${app[i] ?? '없음'}`).join('; ')}>
      {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={ring(f)} className="ring" />)}
      {ang.map((_, i) => {
        const [x, y] = pt(i, R)
        return <line key={i} x1={C} y1={C} x2={x} y2={y} className="spoke" />
      })}
      {po && <polygon points={po} className="shape original" />}
      {pa && <polygon points={pa} className="shape app" />}
      {labels.map((l, i) => {
        const [x, y] = pt(i, R + 26)
        return (
          <text key={l} x={x} y={y} textAnchor="middle" className="radar-label">
            <tspan x={x}>{l}</tspan>
            <tspan x={x} dy="15" className="radar-val">
              원본 {original[i] ?? '–'} · 앱 {app[i] ?? '–'}
            </tspan>
          </text>
        )
      })}
    </svg>
  )
}
