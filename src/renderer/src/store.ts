import { create } from 'zustand'
import type { Evidence, Settings, Step, StudentDetail, StudentSummary } from '@shared/types'
import type { ImportDraft } from '../../import/consultPdf'
import type { AssessRow, AiStoryMeta } from '../../main/assess'
import type { Link } from '../../core/storyline'

export interface AnalysisState {
  assessments: AssessRow[]
  ai: { links: Link[]; meta: AiStoryMeta } | null
}

export type EditorInit = { kind: 'import'; draft: ImportDraft & { alias: string } } | { kind: 'new'; alias: string } | { kind: 'edit'; id: number }

export type AnalyzeTab = 'story' | 'competency' | 'design' | 'roadmap'
export type View = 'student' | 'library' | 'editor'

interface AppState {
  settings: Settings | null
  students: StudentSummary[]
  query: string
  selectedId: number | null
  asOf: number // 기준 시점(학기 순번 1~6)
  detail: StudentDetail | null
  step: Step
  view: View
  analyzeTab: AnalyzeTab
  evidence: Evidence | null
  panelOpen: boolean
  settingsOpen: boolean
  toast: { msg: string; action?: { label: string; run: () => void } } | null
  editor: EditorInit | null
  analysis: AnalysisState | null

  init: () => Promise<void>
  select: (id: number) => Promise<void>
  setAsOf: (asOf: number) => Promise<void>
  setStep: (s: Step) => void
  setView: (v: View) => void
  setAnalyzeTab: (t: AnalyzeTab) => void
  setQuery: (q: string) => void
  showEvidence: (e: Evidence) => void
  togglePanel: (open?: boolean) => void
  openSettings: (open: boolean) => void
  updateSettings: (patch: Partial<Settings>) => Promise<void>
  refreshSettings: () => Promise<void>
  notify: (msg: string, action?: { label: string; run: () => void }) => void
  openEditor: (e: EditorInit) => void
  closeEditor: (savedId?: number) => Promise<void>
  importPdf: (file?: File) => Promise<void>
  loadAnalysis: () => Promise<void>
  setAssessments: (rows: AssessRow[]) => void
}

let toastTimer: ReturnType<typeof setTimeout> | undefined

export const useApp = create<AppState>((set, get) => ({
  settings: null,
  students: [],
  query: '',
  selectedId: null,
  asOf: 6,
  detail: null,
  step: 'diagnose',
  view: 'student',
  analyzeTab: 'story',
  evidence: null,
  panelOpen: false, // 근거를 열 때 저절로 열린다(화면을 넓게 쓰도록 처음엔 닫음)
  settingsOpen: false,
  toast: null,
  editor: null,
  analysis: null,

  init: async () => {
    const [settings, students] = await Promise.all([window.api.getSettings(), window.api.listStudents()])
    set({ settings, students, settingsOpen: !settings.onboarded })
    if (students[0]) await get().select(students[0].id)
  },

  select: async (id) => {
    const s = get().students.find((x) => x.id === id)
    // 학생을 바꾸면 기준 시점은 그 학생의 마지막 기록 학기로 맞춘다
    const asOf = s && s.lastTermIndex > 0 ? s.lastTermIndex : 6
    const detail = await window.api.getStudent(id, asOf)
    set({ selectedId: id, asOf, detail, evidence: null, view: 'student', analysis: await window.api.getAnalysis(id) })
  },

  setAsOf: async (asOf) => {
    const id = get().selectedId
    set({ asOf, evidence: null })
    if (id != null) set({ detail: await window.api.getStudent(id, asOf) })
  },

  setStep: (step) => set({ step, view: 'student' }),
  setView: (view) => set({ view }),
  setAnalyzeTab: (analyzeTab) => set({ analyzeTab }),
  setQuery: (query) => set({ query }),
  showEvidence: (evidence) => set({ evidence, panelOpen: true }),
  togglePanel: (open) => set((s) => ({ panelOpen: open ?? !s.panelOpen })),
  openSettings: (settingsOpen) => set({ settingsOpen }),

  updateSettings: async (patch) => {
    const settings = await window.api.setSettings(patch)
    const students = await window.api.listStudents()
    set({ settings, students })
    const sel = get().selectedId
    if (sel == null || !students.some((s) => s.id === sel)) {
      if (students[0]) await get().select(students[0].id)
      else set({ selectedId: null, detail: null })
    }
  },

  refreshSettings: async () => set({ settings: await window.api.getSettings() }),

  notify: (msg, action) => {
    clearTimeout(toastTimer)
    set({ toast: { msg, action } })
    toastTimer = setTimeout(() => set({ toast: null }), action ? 6000 : 2000)
  },

  openEditor: (editor) => set({ editor, view: 'editor', evidence: null }),

  closeEditor: async (savedId) => {
    const students = await window.api.listStudents()
    const fresh = get().editor?.kind !== 'edit' && savedId != null
    set({ students, editor: null, view: 'student', ...(fresh ? { step: 'diagnose' as Step } : {}) })
    const id = savedId ?? get().selectedId
    if (id != null && students.some((s) => s.id === id)) await get().select(id)
    else if (students[0]) await get().select(students[0].id)
    else set({ selectedId: null, detail: null })
  },

  loadAnalysis: async () => {
    const id = get().selectedId
    if (id != null) set({ analysis: await window.api.getAnalysis(id) })
  },

  setAssessments: (rows) => set((s) => ({ analysis: { ai: s.analysis?.ai ?? null, assessments: rows } })),

  importPdf: async (file) => {
    try {
      const draft = file ? await window.api.importFromFile(file) : await window.api.pickPdf()
      if (draft) get().openEditor({ kind: 'import', draft })
    } catch (e) {
      get().notify('가져오지 못했습니다: ' + (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e)))
    }
  }
}))
