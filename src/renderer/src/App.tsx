import { useEffect } from 'react'
import { useApp } from './store'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { EvidencePanel } from './components/EvidencePanel'
import { SettingsDialog } from './components/SettingsDialog'
import { ScreenLock } from './components/ScreenLock'
import { UpdateToast } from './components/UpdateToast'
import { Diagnose } from './screens/Diagnose'
import { Analyze } from './screens/Analyze'
import { Counsel } from './screens/Counsel'
import { Content } from './screens/Content'
import { STEPS } from '@shared/types'
import { Library } from './screens/Library'
import { StudentEditor } from './screens/StudentEditor'

export function App(): React.JSX.Element {
  const { init, step, view, detail, settings, panelOpen, toast, settingsOpen } = useApp()

  useEffect(() => {
    void init().then(async () => {
      const p = await window.api.pendingResult()
      if (p === 'restored') useApp.getState().notify('백업에서 자료를 되살렸습니다.')
      if (p === 'wiped') useApp.getState().notify('모든 자료를 지웠습니다.')
    })
  }, [init])

  // 키보드: Ctrl+1~4 단계, Ctrl+K 학생 검색, ↑↓ 학생 이동(입력 칸 밖에서)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const st = useApp.getState()
      if (e.ctrlKey && e.key >= '1' && e.key <= '4') {
        e.preventDefault()
        st.setStep(STEPS[Number(e.key) - 1].key)
      } else if (e.ctrlKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        document.getElementById('student-search')?.focus()
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !isTyping(e.target)) {
        const list = filtered(st.students, st.query)
        const i = list.findIndex((s) => s.id === st.selectedId)
        const next = list[i + (e.key === 'ArrowDown' ? 1 : -1)]
        if (next) {
          e.preventDefault()
          void st.select(next.id)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!settings) return <div className="boot">불러오는 중</div>

  return (
    <div
      className={'shell' + (panelOpen && view !== 'editor' ? ' with-panel' : '')}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const f = e.dataTransfer.files[0]
        if (f && f.name.toLowerCase().endsWith('.pdf')) void useApp.getState().importPdf(f)
      }}
    >
      <Sidebar />
      <div className="main">
        {view === 'student' && <TopBar />}
        <main className="content" aria-live="polite">
          {view === 'library' ? (
            <Library />
          ) : view === 'editor' ? (
            <StudentEditor />
          ) : !detail ? (
            <EmptyStudents />
          ) : step === 'diagnose' ? (
            <Diagnose />
          ) : step === 'analyze' ? (
            <Analyze />
          ) : step === 'counsel' ? (
            <Counsel />
          ) : (
            <Content />
          )}
        </main>
      </div>
      {panelOpen && view !== 'editor' && <EvidencePanel />}
      {settingsOpen && <SettingsDialog />}
      <UpdateToast />
      <ScreenLock />
      <div className="toast-zone" role="status">
        {toast && (
          <div className="toast">
            {toast.msg}
            {toast.action && (
              <button className="toast-act" onClick={toast.action.run}>
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyStudents(): React.JSX.Element {
  const { updateSettings, settings, importPdf } = useApp()
  return (
    <section className="empty">
      <h2>학생이 없습니다</h2>
      <p>컨설팅 PDF를 가져오거나, 연구용 시연 모드로 가상 학생을 불러오세요.</p>
      <div className="row">
        <button className="btn" onClick={() => void importPdf()}>
          PDF 가져오기
        </button>
        {!settings?.demoMode && (
          <button className="btn primary" onClick={() => void updateSettings({ demoMode: true })}>
            가상 학생 불러오기
          </button>
        )}
      </div>
    </section>
  )
}

export function filtered<T extends { alias: string; hopeCareer: string }>(list: T[], q: string): T[] {
  const s = q.trim()
  return s ? list.filter((x) => x.alias.includes(s) || x.hopeCareer.includes(s)) : list
}

function isTyping(t: EventTarget | null): boolean {
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement
}
