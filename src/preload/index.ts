// 화면(renderer)이 쓸 수 있는 기능만 좁게 열어 준다. Node·파일 접근은 열지 않는다.
import { contextBridge, ipcRenderer } from 'electron'
import type { Settings, StudentDetail, StudentSummary } from '@shared/types'

const api = {
  getSettings: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
  setSettings: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('settings:set', patch),
  listStudents: (): Promise<StudentSummary[]> => ipcRenderer.invoke('students:list'),
  getStudent: (id: number, asOf: number): Promise<StudentDetail | null> => ipcRenderer.invoke('students:get', id, asOf),
  recordTiming: (sessionId: string, step: string, startedAt: string, endedAt: string): Promise<void> =>
    ipcRenderer.invoke('timing:record', sessionId, step, startedAt, endedAt),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickFolder')
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
