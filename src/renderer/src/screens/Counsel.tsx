// 상담: 왼쪽은 A4 한 장 상담 카드(교사용, PDF 저장), 오른쪽은 상담 일지(날짜·논의·합의·할 일·다음 상담).
// 카드의 강점·보완점은 역량 진단의 최종 판정(교사 > AI > 규칙)을 그대로 쓴다.
import { useMemo, useState } from 'react'
import { useApp } from '../store'
import { termLabel, AREA_LABEL } from '@shared/types'
import { buildCounselCard } from '@core/docModel'
import { DocPreview } from '../components/DocPreview'
import { ipcErr, useDocInput } from '../docInput'
import type { CounselLog } from '../../../main/counsel'

type Draft = Omit<CounselLog, 'id'> & { id: number | null }
const todayIso = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const empty = (): Draft => ({ id: null, date: todayIso(), attendees: '담임, 학생', discussion: '', agreements: '', tasks: '', nextDate: '', roadmapItemIds: [] })

export function Counsel(): React.JSX.Element | null {
  const { detail, asOf, notify } = useApp()
  const { input, logs, setLogs, roadmap } = useDocInput()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const card = useMemo(() => (input ? buildCounselCard(input) : null), [input])
  if (!detail || !input || !card) return null
  const sid = detail.student.id
  const future = roadmap.filter((i) => i.termIndex > asOf)

  const savePdf = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.exportDoc({ studentId: sid, alias: detail.student.alias, asOf, format: 'pdf', doc: card })
      if (r) notify('상담 카드를 PDF로 저장했습니다.', { label: '폴더 열기', run: () => void window.api.revealFile(r.path) })
    } catch (e) {
      notify(ipcErr(e))
    } finally {
      setBusy(false)
    }
  }

  const save = async (): Promise<void> => {
    if (!draft) return
    try {
      setLogs(await window.api.saveLog(sid, { ...draft, nextDate: draft.nextDate || null }))
      setDraft(null)
      notify('상담 일지를 저장했습니다.')
    } catch (e) {
      notify(ipcErr(e))
    }
  }
  const field = (k: keyof Draft) => ({
    value: (draft?.[k] as string | null) ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft((d) => (d ? { ...d, [k]: e.target.value } : d))
  })

  return (
    <div className="counsel-grid">
      <section className="block">
        <div className="block-head">
          <h2 className="block-title">상담 카드</h2>
          <span className="muted small-note">교사용 A4 한 장 · {termLabel(asOf)}까지 기록 기준</span>
          <button className="btn primary" disabled={busy} onClick={() => void savePdf()}>
            {busy ? '저장 중' : 'PDF로 저장'}
          </button>
        </div>
        <DocPreview doc={card} height={1123} />
      </section>

      <section className="block counsel-log">
        <div className="block-head">
          <h2 className="block-title">상담 일지</h2>
          <span className="muted small-note">{logs.length}회</span>
          {!draft && (
            <button className="btn" onClick={() => setDraft(empty())}>
              새 일지
            </button>
          )}
        </div>

        {draft && (
          <form
            className="log-form"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <div className="row">
              <label>
                상담 날짜
                <input className="field" type="date" required {...field('date')} />
              </label>
              <label className="grow-label">
                참석
                <input className="field" {...field('attendees')} placeholder="담임, 학생, 보호자" />
              </label>
            </div>
            <label>
              논의 내용
              <textarea className="field" rows={4} {...field('discussion')} placeholder="상담 카드의 핵심 질문에 학생이 한 답, 고민 등" />
            </label>
            <label>
              합의 사항
              <textarea className="field" rows={2} {...field('agreements')} />
            </label>
            <label>
              할 일 <span className="muted">(줄마다 한 가지 — 가이드북 체크리스트에 들어갑니다)</span>
              <textarea className="field" rows={3} {...field('tasks')} />
            </label>
            {future.length > 0 && (
              <fieldset className="log-links">
                <legend>이번 상담에서 다룬 로드맵 항목</legend>
                {future.map((i) => (
                  <label key={i.id} className="check">
                    <input
                      type="checkbox"
                      checked={draft.roadmapItemIds.includes(i.id)}
                      onChange={(e) => setDraft({ ...draft, roadmapItemIds: e.target.checked ? [...draft.roadmapItemIds, i.id] : draft.roadmapItemIds.filter((x) => x !== i.id) })}
                    />
                    {termLabel(i.termIndex)} {AREA_LABEL[i.area]} · {i.title}
                  </label>
                ))}
              </fieldset>
            )}
            <div className="row">
              <label>
                다음 상담
                <input className="field" type="date" min={draft.date} {...field('nextDate')} />
              </label>
              <span className="spacer" />
              <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
                취소
              </button>
              <button className="btn primary">{draft.id ? '고친 내용 저장' : '저장'}</button>
            </div>
          </form>
        )}

        {logs.length ? (
          <ol className="log-list">
            {logs.map((l) => (
              <li key={l.id}>
                <div className="log-head">
                  <strong className="num">{l.date}</strong>
                  <span className="muted">{l.attendees}</span>
                  <span className="spacer" />
                  <button className="link-btn small" onClick={() => setDraft({ ...l, nextDate: l.nextDate ?? '' })}>
                    고치기
                  </button>
                  <button
                    className="link-btn small danger"
                    onClick={async () => {
                      if (!window.confirm(`${l.date} 상담 일지를 지울까요? 되돌릴 수 없습니다.`)) return
                      setLogs(await window.api.deleteLog(sid, l.id))
                    }}
                  >
                    지우기
                  </button>
                </div>
                {l.discussion && <p className="log-body">{l.discussion}</p>}
                <dl className="log-kv">
                  {l.agreements && (
                    <>
                      <dt>합의</dt>
                      <dd>{l.agreements}</dd>
                    </>
                  )}
                  {l.tasks && (
                    <>
                      <dt>할 일</dt>
                      <dd>
                        <ul>
                          {l.tasks.split('\n').filter(Boolean).map((t) => (
                            <li key={t}>{t}</li>
                          ))}
                        </ul>
                      </dd>
                    </>
                  )}
                  {l.roadmapItemIds.length > 0 && (
                    <>
                      <dt>로드맵</dt>
                      <dd>{roadmap.filter((i) => l.roadmapItemIds.includes(i.id)).map((i) => i.title).join(', ') || '지워진 항목'}</dd>
                    </>
                  )}
                  {l.nextDate && (
                    <>
                      <dt>다음 상담</dt>
                      <dd className="num">{l.nextDate}</dd>
                    </>
                  )}
                </dl>
              </li>
            ))}
          </ol>
        ) : (
          !draft && <p className="muted">아직 상담 기록이 없습니다. 상담 카드를 보며 이야기한 뒤 '새 일지'로 남기세요.</p>
        )}
      </section>
    </div>
  )
}
