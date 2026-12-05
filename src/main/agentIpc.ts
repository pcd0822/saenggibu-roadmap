// 자료 폴더·AI 관련 IPC. 자료 폴더는 읽기만 하고, 바뀌면(파일 추가·수정·삭제) 2초 뒤 증분 색인한다.
import { watch, type FSWatcher } from 'node:fs'
import { ipcMain, type BrowserWindow } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import type { AiProvider, DocRow, IndexProgress } from '@shared/types'
import { AI_MODELS } from '@shared/types'
import { getSettings } from './db'
import { decryptText, getKey, keyStatus, setKey } from './secrets'
import { emptyProgress, indexFolder } from '../agent/indexer'
import { checkLibrary, listDocs, readChunkForView, searchDocs, updateDoc } from '../agent/library'
import { ask, previewSend, type AskInput } from '../agent/agent'
import type { MaskTerm } from '../agent/pseudonymize'
import type { Provider } from '../agent/providers/types'
import { ClaudeProvider } from '../agent/providers/claude'
import { GeminiProvider } from '../agent/providers/gemini'
import { OllamaProvider } from '../agent/providers/ollama'

let progress: IndexProgress = emptyProgress()
let watcher: FSWatcher | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let pending = false
let current: AbortController | null = null

export function registerAgentIpc(db: DatabaseSync, getWin: () => BrowserWindow | null): void {
  const send = (p: IndexProgress): void => {
    progress = p
    getWin()?.webContents.send('library:progress', p)
  }

  async function reindex(): Promise<IndexProgress> {
    const folder = getSettings(db).referenceFolder
    if (!folder) return progress
    if (progress.running) {
      pending = true
      return progress
    }
    try {
      await indexFolder(db, folder, send)
    } catch (e) {
      send({ ...emptyProgress(), failed: 1, current: e instanceof Error ? e.message : String(e) })
    }
    if (pending) {
      pending = false
      return reindex()
    }
    return progress
  }

  function startWatch(): void {
    watcher?.close()
    watcher = null
    const folder = getSettings(db).referenceFolder
    if (!folder) return
    try {
      watcher = watch(folder, { recursive: true, persistent: false }, () => {
        clearTimeout(timer)
        timer = setTimeout(() => void reindex(), 2000)
      })
    } catch {
      /* 폴더가 없으면 감시하지 않는다 */
    }
  }

  ipcMain.handle('library:reindex', () => reindex())
  ipcMain.handle('library:progress', () => progress)
  ipcMain.handle('library:list', (): { docs: DocRow[]; warnings: string[] } => {
    const docs = listDocs(db)
    return { docs, warnings: getSettings(db).referenceFolder ? checkLibrary(docs, new Date().getFullYear()) : [] }
  })
  ipcMain.handle('library:update', (_e, id: number, patch: Partial<DocRow>) => updateDoc(db, id, patch))
  ipcMain.handle('library:search', (_e, q: string) => searchDocs(db, String(q).slice(0, 100), { limit: 20 }))
  ipcMain.handle('library:chunk', (_e, id: number) => readChunkForView(db, id))
  ipcMain.handle('library:folderChanged', () => {
    // 폴더를 바꾸면 이전 폴더의 색인을 비우고 새로 만든다
    db.exec("INSERT INTO chunks_fts(chunks_fts) VALUES('delete-all'); DELETE FROM chunks; DELETE FROM docs WHERE id NOT IN (SELECT doc_id FROM cutoffs WHERE doc_id IS NOT NULL);")
    startWatch()
    return reindex()
  })

  // ---------- AI ----------
  ipcMain.handle('ai:keyStatus', () => keyStatus())
  ipcMain.handle('ai:setKey', (_e, name: 'claude' | 'gemini', value: string | null) => {
    setKey(name, value)
    return keyStatus()
  })
  ipcMain.handle('ai:ping', async () => {
    const { provider, model } = makeProvider()
    if (!provider) return { ok: false, error: '쓸 AI 를 고르고 키를 넣어 주세요.' }
    try {
      await provider.ping(model)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle('ai:preview', (_e, q: string, studentId: number | null, asOf: number) => {
    const s = getSettings(db)
    const { model } = makeProvider()
    return previewSend(input(q, studentId, asOf), s.aiProvider, model)
  })
  ipcMain.handle('ai:ask', async (_e, q: string, studentId: number | null, asOf: number) => {
    const { provider, model, error } = makeProvider()
    if (!provider) return { ok: false, text: '', sources: [], trace: [], notFound: true, error }
    current?.abort()
    current = new AbortController()
    try {
      return await ask(input(q, studentId, asOf), provider, model, current.signal)
    } finally {
      current = null
    }
  })
  ipcMain.handle('ai:cancel', () => current?.abort())

  function input(q: string, studentId: number | null, asOf: number): AskInput {
    return { db, question: String(q).slice(0, 2000), studentId, asOf: Math.min(6, Math.max(1, asOf)), maskTerms: maskTerms(db) }
  }

  function makeProvider(): { provider: Provider | null; model: string; error?: string } {
    return providerFor(db)
  }

  startWatch()
  if (getSettings(db).referenceFolder) setTimeout(() => void reindex(), 1500)
}

/** 설정에 맞는 AI 공급자. 꺼져 있거나 키가 없으면 provider 는 null 이고 error 에 까닭 */
export function providerFor(db: DatabaseSync): { provider: Provider | null; model: string; error?: string } {
  {
    const s = getSettings(db)
    const p: AiProvider = s.aiProvider
    if (p === 'none') return { provider: null, model: '', error: 'AI 연결이 꺼져 있습니다. 설정에서 AI 를 고르세요.' }
    const model = s.aiModel || AI_MODELS[p][0]
    try {
      if (p === 'ollama') return { provider: new OllamaProvider(s.ollamaUrl), model }
      const key = getKey(p)
      if (!key) return { provider: null, model, error: 'API 키가 없습니다. 설정에서 키를 넣어 주세요.' }
      return { provider: p === 'claude' ? new ClaudeProvider(key) : new GeminiProvider(key), model }
    } catch (e) {
      return { provider: null, model, error: e instanceof Error ? e.message : String(e) }
    }
  }
}

/** 가명 처리할 낱말: 설정의 낱말(학교·교사 등) + 학생 실명(암호화 저장분) */
export function maskTerms(db: DatabaseSync): MaskTerm[] {
  const terms: MaskTerm[] = getSettings(db).maskWords.map((w) => ({ text: w, kind: /학교|고$/.test(w) ? '학교' : '기타' }))
  const rows = db.prepare('SELECT real_name_enc FROM students WHERE real_name_enc IS NOT NULL').all() as { real_name_enc: Uint8Array }[]
  for (const r of rows) {
    const name = decryptText(r.real_name_enc)
    if (name) {
      terms.push({ text: name, kind: '이름' })
      if (name.length === 3 && !name.includes('*')) terms.push({ text: name.slice(1), kind: '이름' }) // 성을 뺀 이름으로 부르는 경우
    }
  }
  return terms
}
