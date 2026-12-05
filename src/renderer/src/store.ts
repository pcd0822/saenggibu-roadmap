import { create } from 'zustand'
import type { Evidence, Settings, Step, StudentDetail, StudentSummary } from '@shared/types'

export type AnalyzeTab = 'story' | 'competency' | 'design' | 'roadmap'
export type View = 'student' | 'library'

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
  toast: string | null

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
  notify: (msg: string) => void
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
  panelOpen: true,
  settingsOpen: false,
  toast: null,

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
    set({ selectedId: id, asOf, detail, evidence: null, view: 'student' })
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

  notify: (msg) => {
    clearTimeout(toastTimer)
    set({ toast: msg })
    toastTimer = setTimeout(() => set({ toast: null }), 2000)
  }
}))
