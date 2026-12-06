// 화면(renderer)이 쓸 수 있는 기능만 좁게 열어 준다. Node·파일 접근은 열지 않는다.
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ImportDraft } from '../import/consultPdf'
import type { StudentData } from '../main/db'
import type { CsvGrade } from '../core/csv'
import type { AssessRow, AiStoryMeta } from '../main/assess'
import type { Link } from '../core/storyline'
import type { Level } from '../core/competency'
import type { CutoffRow } from '../core/position'
import type { SkippedPart } from '../agent/cutoffs'
import type { RoadmapItem } from '../main/roadmap'
import type { CounselLog } from '../main/counsel'
import type { ExportReq } from '../main/exportIpc'
import type { UpdateInfo, UpdateProgress } from '../core/update'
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
  cancelAsk: (): Promise<void> => ipcRenderer.invoke('ai:cancel'),

  // 가져오기·편집
  pickPdf: (): Promise<(ImportDraft & { alias: string }) | null> => ipcRenderer.invoke('import:pickPdf'),
  importFromFile: (f: File): Promise<ImportDraft & { alias: string }> => ipcRenderer.invoke('import:fromPath', webUtils.getPathForFile(f)),
  saveImport: (d: StudentData, extra: { maskedName: string | null; schoolName: string | null; addSchool: boolean }): Promise<number> => ipcRenderer.invoke('import:save', d, extra),
  newStudent: (d: StudentData): Promise<number> => ipcRenderer.invoke('student:new', d),
  loadStudent: (id: number): Promise<StudentData | null> => ipcRenderer.invoke('student:load', id),
  saveStudent: (id: number, d: StudentData): Promise<number> => ipcRenderer.invoke('student:save', id, d),
  deleteStudent: (id: number): Promise<void> => ipcRenderer.invoke('student:delete', id),
  nextAlias: (): Promise<string> => ipcRenderer.invoke('student:nextAlias'),
  pickGradeCsv: (): Promise<{ grades: CsvGrade[]; errors: string[] } | null> => ipcRenderer.invoke('grades:pickCsv'),
  parseGradeText: (t: string): Promise<{ grades: CsvGrade[]; errors: string[] }> => ipcRenderer.invoke('grades:parseText', t),

  // 분석
  getAnalysis: (studentId: number): Promise<{ assessments: AssessRow[]; ai: { links: Link[]; meta: AiStoryMeta } | null }> => ipcRenderer.invoke('analysis:get', studentId),
  setLevel: (a: { studentId: number; asOf: number; item: string; level: Level; note?: string; evidenceIds?: number[] }): Promise<AssessRow[]> => ipcRenderer.invoke('assess:set', a),
  revertLevel: (a: { studentId: number; asOf: number; item: string; level: Level }): Promise<AssessRow[]> => ipcRenderer.invoke('assess:revert', a),
  previewAnalysis: (studentId: number, asOf: number): Promise<{ provider: string; model: string; system: string; user: string; replaced: { token: string; kind: string }[] } | null> => ipcRenderer.invoke('analysis:previewAi', studentId, asOf),
  runAnalysis: (studentId: number, asOf: number): Promise<{ ok: boolean; error?: string; links?: number; items?: number; dropped?: number }> => ipcRenderer.invoke('analysis:runAi', studentId, asOf),
  cancelAnalysis: (): Promise<void> => ipcRenderer.invoke('analysis:cancel'),

  // 설계·로드맵
  refreshCutoffs: (): Promise<{ added: number; kept: number; notes: string[]; skipped: SkippedPart[] }> => ipcRenderer.invoke('cutoffs:refresh'),
  skippedCutoffs: (): Promise<SkippedPart[]> => ipcRenderer.invoke('cutoffs:skipped'),
  previewCutoffAi: (): Promise<{ provider: string; model: string; parts: number; total: number; system: string; user: string; replaced: { token: string; kind: string }[] } | null> => ipcRenderer.invoke('cutoffs:previewAi'),
  runCutoffAi: (): Promise<{ ok: boolean; error?: string; added: number; dropped: number; parts: number; failed: string[]; left: number }> => ipcRenderer.invoke('cutoffs:runAi'),
  cancelCutoffAi: (): Promise<void> => ipcRenderer.invoke('cutoffs:cancelAi'),
  listCutoffs: (f: { university?: string; department?: string; verifiedOnly?: boolean }): Promise<CutoffRow[]> => ipcRenderer.invoke('cutoffs:list', f),
  updateCutoff: (id: number, patch: Partial<Omit<CutoffRow, 'id' | 'source'>>): Promise<void> => ipcRenderer.invoke('cutoffs:update', id, patch),
  verifyCutoffs: (ids: number[], v: boolean): Promise<void> => ipcRenderer.invoke('cutoffs:verifyMany', ids, v),
  checkRules: (words: string[]): Promise<{ noDocs: boolean; hits: (SearchHit & { word: string })[] }> => ipcRenderer.invoke('plan:checkRules', words),
  listRoadmap: (sid: number): Promise<RoadmapItem[]> => ipcRenderer.invoke('roadmap:list', sid),
  addRoadmap: (sid: number, item: Omit<RoadmapItem, 'id' | 'sort'>): Promise<RoadmapItem[]> => ipcRenderer.invoke('roadmap:add', sid, item),
  updateRoadmap: (sid: number, id: number, patch: Partial<RoadmapItem>): Promise<RoadmapItem[]> => ipcRenderer.invoke('roadmap:update', sid, id, patch),
  deleteRoadmap: (sid: number, id: number): Promise<RoadmapItem[]> => ipcRenderer.invoke('roadmap:delete', sid, id),

  // 상담·콘텐츠
  listLogs: (sid: number): Promise<CounselLog[]> => ipcRenderer.invoke('counsel:list', sid),
  saveLog: (sid: number, log: Omit<CounselLog, 'id'> & { id?: number | null }): Promise<CounselLog[]> => ipcRenderer.invoke('counsel:save', sid, log),
  deleteLog: (sid: number, id: number): Promise<CounselLog[]> => ipcRenderer.invoke('counsel:delete', sid, id),
  exportDoc: (req: ExportReq): Promise<{ path: string } | null> => ipcRenderer.invoke('export:doc', req),
  revealFile: (p: string): Promise<void> => ipcRenderer.invoke('export:reveal', p),
  listDeliverables: (sid: number): Promise<{ id: number; kind: string; asOf: number; options: string; filePath: string; createdAt: string; exists: boolean }[]> => ipcRenderer.invoke('deliverables:list', sid),

  // 자료 관리·잠금
  demoReferencePath: (): Promise<string> => ipcRenderer.invoke('demo:referencePath'),
  timingSummary: (): Promise<{ sessions: number; steps: { step: string; n: number; mean: number; median: number }[] }> => ipcRenderer.invoke('data:timingSummary'),
  exportTimings: (): Promise<{ path: string } | null> => ipcRenderer.invoke('data:timingsCsv'),
  backup: (pw: string): Promise<{ path: string } | null> => ipcRenderer.invoke('data:backup', pw),
  restore: (pw: string): Promise<{ ok: true } | null> => ipcRenderer.invoke('data:restore', pw),
  wipeAll: (confirmText: string): Promise<{ ok: true }> => ipcRenderer.invoke('data:wipeAll', confirmText),
  pendingResult: (): Promise<'wiped' | 'restored' | null> => ipcRenderer.invoke('data:pending'),
  hasPin: (): Promise<boolean> => ipcRenderer.invoke('lock:hasPin'),
  setPin: (pin: string | null): Promise<void> => ipcRenderer.invoke('lock:setPin', pin),
  verifyPin: (pin: string): Promise<boolean> => ipcRenderer.invoke('lock:verify', pin),

  // 새 버전 알림
  checkUpdate: (): Promise<UpdateInfo | null> => ipcRenderer.invoke('update:check'),
  installUpdate: (): Promise<{ ok: boolean; message?: string }> => ipcRenderer.invoke('update:install'),
  cancelUpdate: (): Promise<void> => ipcRenderer.invoke('update:cancel'),
  openUpdateNotes: (): Promise<void> => ipcRenderer.invoke('update:openNotes'),
  onUpdateAvailable: (cb: (u: UpdateInfo) => void): (() => void) => {
    const h = (_e: unknown, u: UpdateInfo): void => cb(u)
    ipcRenderer.on('update:available', h)
    return () => ipcRenderer.removeListener('update:available', h)
  },
  onUpdateProgress: (cb: (p: UpdateProgress) => void): (() => void) => {
    const h = (_e: unknown, p: UpdateProgress): void => cb(p)
    ipcRenderer.on('update:progress', h)
    return () => ipcRenderer.removeListener('update:progress', h)
  }
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
