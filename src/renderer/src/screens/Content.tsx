// 콘텐츠: 학생에게 줄 진로·진학 가이드북과 탐구 설계 학습지. 미리보기가 곧 PDF 이고, PPTX 로도 내보낸다.
// 학생용이라 기록 원문·입결은 교사가 켤 때만 들어간다. 문구 틀은 '문구 고치기'에서 바꾸며 설정에 남는다.
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { buildGuidebook, buildWorksheet, type Doc } from '@core/docModel'
import { DEFAULT_TEMPLATES, mergeTemplates, type DocTemplates } from '@shared/templates'
import { DocPreview } from '../components/DocPreview'
import { ipcErr, useDocInput } from '../docInput'

type Kind = '가이드북' | '학습지'
type Deliv = Awaited<ReturnType<typeof window.api.listDeliverables>>[number]

export function Content(): React.JSX.Element | null {
  const { detail, asOf, notify, settings, updateSettings } = useApp()
  const { input } = useDocInput()
  const [kind, setKind] = useState<Kind>('가이드북')
  const [showAdmission, setShowAdmission] = useState(false)
  const [showQuotes, setShowQuotes] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [editing, setEditing] = useState<DocTemplates | null>(null)
  const [made, setMade] = useState<Deliv[]>([])
  const sid = detail?.student.id

  useEffect(() => {
    if (sid != null) void window.api.listDeliverables(sid).then(setMade)
  }, [sid])
  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setEditing(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing])

  const doc = useMemo<Doc | null>(() => {
    if (!input) return null
    return kind === '가이드북' ? buildGuidebook(input, { showAdmission, showQuotes }) : buildWorksheet(input)
  }, [input, kind, showAdmission, showQuotes])
  if (!detail || !doc || sid == null) return null

  const exportAs = async (format: 'pdf' | 'pptx'): Promise<void> => {
    setBusy(format)
    try {
      const r = await window.api.exportDoc({ studentId: sid, alias: detail.student.alias, asOf, format, doc, options: kind === '가이드북' ? { showAdmission, showQuotes } : {} })
      if (r) {
        notify(`${kind}를 ${format.toUpperCase()}로 저장했습니다.`, { label: '폴더 열기', run: () => void window.api.revealFile(r.path) })
        setMade(await window.api.listDeliverables(sid))
      }
    } catch (e) {
      notify(ipcErr(e))
    } finally {
      setBusy(null)
    }
  }

  const saveTemplates = async (t: DocTemplates | null): Promise<void> => {
    await updateSettings({ docTemplates: t })
    setEditing(null)
    notify(t ? '문구 틀을 저장했습니다.' : '문구 틀을 기본값으로 되돌렸습니다.')
  }

  return (
    <div className="content-screen">
      <div className="content-bar">
        <div className="seg" role="radiogroup" aria-label="만들 자료">
          {(['가이드북', '학습지'] as Kind[]).map((k) => (
            <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === '가이드북' ? '진로·진학 가이드북' : '탐구 설계 학습지'}
            </button>
          ))}
        </div>
        {kind === '가이드북' && (
          <>
            <label className="check">
              <input type="checkbox" checked={showAdmission} onChange={(e) => setShowAdmission(e.target.checked)} />
              전형별 위치 넣기
            </label>
            <label className="check">
              <input type="checkbox" checked={showQuotes} onChange={(e) => setShowQuotes(e.target.checked)} />
              기록 원문 한 쌍 넣기
            </label>
          </>
        )}
        <span className="spacer" />
        <button className="btn ghost" onClick={() => setEditing(mergeTemplates(settings?.docTemplates))}>
          문구 고치기
        </button>
        <button className="btn" disabled={!!busy} onClick={() => void exportAs('pptx')}>
          {busy === 'pptx' ? '만드는 중' : 'PPTX로 저장'}
        </button>
        <button className="btn primary" disabled={!!busy} onClick={() => void exportAs('pdf')}>
          {busy === 'pdf' ? '만드는 중' : 'PDF로 저장'}
        </button>
      </div>
      <p className="note">
        {kind === '가이드북'
          ? '학생에게 배부할 자료입니다. 점수와 판정 근거 문장은 넣지 않고, 입결과 기록 원문은 위에서 켤 때만 들어갑니다.'
          : '학생이 스스로 채우는 빈칸 학습지입니다. 탐구 아이디어 세 개와 돌아보기 질문으로 만듭니다.'}
      </p>

      <div className="content-main">
        <DocPreview doc={doc} height={1400} />
        <aside className="made">
          <h3>만든 자료</h3>
          {made.length ? (
            <ul>
              {made.map((d) => (
                <li key={d.id}>
                  <span>{d.kind}</span>
                  <span className="muted num">{new Date(d.createdAt.replace(" ", "T") + "Z").toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="muted">{(JSON.parse(d.options || '{}') as { format?: string }).format?.toUpperCase()}</span>
                  {d.exists ? (
                    <button className="link-btn small" onClick={() => void window.api.revealFile(d.filePath)}>
                      위치
                    </button>
                  ) : (
                    <span className="muted small">옮겨짐</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">아직 없습니다.</p>
          )}
        </aside>
      </div>

      {editing && (
        <div className="modal-back" role="presentation" onClick={() => setEditing(null)}>
          <div className="modal tmpl" role="dialog" aria-modal="true" aria-label="문구 고치기" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <h2>문구 고치기</h2>
              <p className="muted">모든 학생의 자료에 함께 쓰이는 머리말과 질문입니다. 학생 이름이나 개인 정보는 넣지 마세요.</p>
            </header>
            <div className="modal-body">
              <label>
                가이드북 첫머리
                <textarea className="field" rows={3} value={editing.guideIntro} onChange={(e) => setEditing({ ...editing, guideIntro: e.target.value })} />
              </label>
              {Object.keys(DEFAULT_TEMPLATES.chapterNotes).map((h) => (
                <label key={h}>
                  '{h}' 머리말
                  <textarea className="field" rows={2} value={editing.chapterNotes[h] ?? ''} onChange={(e) => setEditing({ ...editing, chapterNotes: { ...editing.chapterNotes, [h]: e.target.value } })} />
                </label>
              ))}
              <label>
                학습지 돌아보기 질문 <span className="muted">(줄마다 하나)</span>
                <textarea className="field" rows={4} value={editing.worksheetQuestions.join('\n')} onChange={(e) => setEditing({ ...editing, worksheetQuestions: e.target.value.split('\n') })} />
              </label>
              <label>
                가이드북 아랫단
                <input className="field" value={editing.guideFooter} onChange={(e) => setEditing({ ...editing, guideFooter: e.target.value })} />
              </label>
              <label>
                상담 카드 아랫단
                <input className="field" value={editing.cardFooter} onChange={(e) => setEditing({ ...editing, cardFooter: e.target.value })} />
              </label>
            </div>
            <footer className="modal-foot">
              <button className="btn ghost" onClick={() => void saveTemplates(null)}>
                기본값으로
              </button>
              <span className="spacer" />
              <button className="btn" onClick={() => setEditing(null)}>
                취소
              </button>
              <button className="btn primary" onClick={() => void saveTemplates({ ...editing, worksheetQuestions: editing.worksheetQuestions.map((q) => q.trim()).filter(Boolean) })}>
                저장
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}
