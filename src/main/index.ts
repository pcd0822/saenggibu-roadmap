// 앱 본체: 창 하나, 로컬 DB, 화면과 주고받는 IPC.
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import {
  getSettings, getStudent, insertStudent, listStudents, openDb, recordTiming,
  removeVirtualStudents, setSettings, type SeedStudent
} from './db'
import seed from '../../sample-data/virtual-students.json'
import type { Settings } from '@shared/types'
import { registerAgentIpc } from './agentIpc'
import { registerStudentIpc } from './studentIpc'
import { registerAnalysisIpc } from './analysisIpc'
import { registerPlanIpc } from './planIpc'
import { registerExportIpc } from './exportIpc'
import { applyPending, registerDataIpc } from './dataIpc'
import { initSecrets } from './secrets'
import { registerUpdater } from './updater'

// 시험·화면 캡처는 SGB_DATA_DIR 로 앱 데이터 폴더를 따로 둔다(사용자 데이터와 섞지 않음).
if (process.env.SGB_DATA_DIR) app.setPath('userData', process.env.SGB_DATA_DIR)

let db: DatabaseSync
let mainWin: BrowserWindow | null = null

function ensureDemoData(): void {
  const s = getSettings(db)
  const seeds = (seed as { students: SeedStudent[] }).students
  const have = listStudents(db, { virtual: true }).length
  if (s.demoMode && have !== seeds.length) {
    removeVirtualStudents(db)
    for (const st of seeds) insertStudent(db, st, true)
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 720,
    show: false,
    backgroundColor: '#FBFAF7',
    title: '생기부 로드맵',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  mainWin = win
  win.on('closed', () => (mainWin = null))
  win.once('ready-to-show', () => win.show())
  // 외부 링크는 앱 안에서 열지 않는다
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => getSettings(db))
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
    const before = getSettings(db)
    const after = setSettings(db, patch)
    if (before.demoMode && !after.demoMode) removeVirtualStudents(db)
    if (!before.demoMode && after.demoMode) ensureDemoData()
    return after
  })
  ipcMain.handle('students:list', () => listStudents(db))
  ipcMain.handle('students:get', (_e, id: number, asOf: number) => getStudent(db, id, Math.min(6, Math.max(1, asOf))))
  ipcMain.handle('timing:record', (_e, sessionId: string, step: string, startedAt: string, endedAt: string) =>
    recordTiming(db, sessionId, step, startedAt, endedAt)
  )
  // 시연용 가상 자료 폴더(설치본은 resources/demo-reference, 개발 중엔 sample-data/reference)
  ipcMain.handle('demo:referencePath', () => (app.isPackaged ? join(process.resourcesPath, 'demo-reference') : join(app.getAppPath(), 'sample-data', 'reference')))
  ipcMain.handle('dialog:pickFolder', async () => {
    const r = await dialog.showOpenDialog({ title: '자료 폴더 고르기', properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })
}

app.whenReady().then(() => {
  const dir = app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  const pending = applyPending(dir) // 기다리던 복원·지우기
  db = openDb(join(dir, 'saenggibu.db'))
  initSecrets(dir)
  ensureDemoData()
  registerIpc()
  registerAgentIpc(db, () => mainWin)
  registerStudentIpc(db)
  registerAnalysisIpc(db)
  registerPlanIpc(db)
  registerExportIpc(db, () => mainWin)
  registerDataIpc(db, () => mainWin)
  ipcMain.handle('data:pending', () => pending)
  registerUpdater(db, () => mainWin)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  db?.close()
  app.quit()
})
