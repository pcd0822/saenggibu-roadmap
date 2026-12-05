// 화면(renderer)이 쓸 수 있는 기능만 좁게 열어 준다. Node·파일 접근은 열지 않는다.
import { contextBridge, ipcRenderer } from 'electron'
import type { AgentAnswer, DocRow, IndexProgress, SearchHit, SendPreview, Settings, StudentDetail, StudentSummary } from '@shared/types'

const api = {
  getSettings: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
  setSettings: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('settings:set', patch),
  listStudents: (): Promise<StudentSummary[]> => ipcRenderer.invoke('students:list'),
  getStudent: (id: number, asOf: number): Promise<StudentDetail | null> => ipcRenderer.invoke('students:get', id, asOf),
  recordTiming: (sessionId: string, step: string, startedAt: string, endedAt: string): Promise<void> =>
    ipcRenderer.invoke('timing:record', sessionId, step, startedAt, endedAt),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickFolder'),

  // 자료 폴더
  reindex: (): Promise<IndexProgress> => ipcRenderer.invoke('library:reindex'),
  folderChanged: (): Promise<IndexProgress> => ipcRenderer.invoke('library:folderChanged'),
  indexProgress: (): Promise<IndexProgress> => ipcRenderer.invoke('library:progress'),
  onIndexProgress: (cb: (p: IndexProgress) => void): (() => void) => {
    const h = (_e: unknown, p: IndexProgress): void => cb(p)
    ipcRenderer.on('library:progress', h)
    return () => ipcRenderer.removeListener('library:progress', h)
  },
  listDocs: (): Promise<{ docs: DocRow[]; warnings: string[] }> => ipcRenderer.invoke('library:list'),
  updateDoc: (id: number, patch: Partial<DocRow>): Promise<void> => ipcRenderer.invoke('library:update', id, patch),
  searchDocs: (q: string): Promise<SearchHit[]> => ipcRenderer.invoke('library:search', q),
  readChunk: (id: number): Promise<{ chunkId: number; relPath: string; page: string | null; body: string } | null> => ipcRenderer.invoke('library:chunk', id),

  // AI (키는 넣기만 하고 꺼내 볼 수 없다)
  keyStatus: (): Promise<{ claude: boolean; gemini: boolean }> => ipcRenderer.invoke('ai:keyStatus'),
  setKey: (name: 'claude' | 'gemini', value: string | null): Promise<{ claude: boolean; gemini: boolean }> => ipcRenderer.invoke('ai:setKey', name, value),
  pingAi: (): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('ai:ping'),
  previewAsk: (q: string, studentId: number | null, asOf: number): Promise<SendPreview> => ipcRenderer.invoke('ai:preview', q, studentId, asOf),
  ask: (q: string, studentId: number | null, asOf: number): Promise<AgentAnswer> => ipcRenderer.invoke('ai:ask', q, studentId, asOf),
  cancelAsk: (): Promise<void> => ipcRenderer.invoke('ai:cancel')
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
