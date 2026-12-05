// 상담 일지·문서 내보내기 IPC. 파일은 교사가 고른 자리에만 저장하고, 무엇을 언제 만들었는지(경로)만 DB 에 남긴다.
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import type { Doc } from '../core/docModel'
import { renderDocHtml } from '../core/docHtml'
import { docToPptx } from './pptx'
import { deleteLog, listLogs, saveLog, type CounselLog } from './counsel'

let fontCache: string | null | undefined
function fontSrc(): string | undefined {
  if (fontCache === undefined) {
    const f = join(app.getAppPath(), 'node_modules', 'pretendard', 'dist', 'web', 'variable', 'woff2', 'PretendardVariable.woff2')
    fontCache = existsSync(f) ? `url(data:font/woff2;base64,${readFileSync(f).toString('base64')}) format('woff2')` : null
  }
  return fontCache ?? undefined
}

/** 숨은 창에서 HTML 을 열어 A4 PDF 로 찍는다. 임시 HTML 은 바로 지운다. */
export async function htmlToPdf(html: string): Promise<Buffer> {
  const tmp = join(app.getPath('temp'), `sgr-print-${randomBytes(6).toString('hex')}.html`)
  writeFileSync(tmp, html, 'utf8')
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await win.loadFile(tmp)
    await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true').catch(() => true)
    return await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
  } finally {
    win.destroy()
    try {
      unlinkSync(tmp)
    } catch {
      /* 이미 지워짐 */
    }
  }
}

const yymmdd = (): string => {
  const d = new Date()
  return `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

export interface ExportReq {
  studentId: number
  alias: string
  asOf: number
  format: 'pdf' | 'pptx'
  doc: Doc
  options?: Record<string, unknown>
}

export function registerExportIpc(db: DatabaseSync, getWin: () => BrowserWindow | null): void {
  ipcMain.handle('counsel:list', (_e, sid: number) => listLogs(db, sid))
  ipcMain.handle('counsel:save', (_e, sid: number, log: Omit<CounselLog, 'id'> & { id?: number | null }) => {
    saveLog(db, sid, log)
    return listLogs(db, sid)
  })
  ipcMain.handle('counsel:delete', (_e, sid: number, id: number) => {
    deleteLog(db, sid, id)
    return listLogs(db, sid)
  })

  ipcMain.handle('export:doc', async (_e, req: ExportReq) => {
    const ext = req.format
    const name = `${req.alias.replace(/[\\/:*?"<>|]/g, '')}_${req.doc.kind}_${yymmdd()}.${ext}`
    const win = getWin()
    const opts = { title: `${req.doc.kind} 저장`, defaultPath: join(app.getPath('documents'), name), filters: [ext === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: 'PowerPoint', extensions: ['pptx'] }] }
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return null
    const buf = ext === 'pdf' ? await htmlToPdf(renderDocHtml(req.doc, fontSrc())) : await docToPptx(req.doc)
    writeFileSync(r.filePath, buf)
    db.prepare('INSERT INTO deliverables(student_id, kind, as_of, options_json, file_path) VALUES (?,?,?,?,?)').run(req.studentId, req.doc.kind, req.asOf, JSON.stringify({ format: ext, ...(req.options ?? {}) }), r.filePath)
    return { path: r.filePath }
  })
  ipcMain.handle('export:reveal', (_e, p: string) => {
    if (existsSync(p)) shell.showItemInFolder(p)
  })
  ipcMain.handle('deliverables:list', (_e, sid: number) =>
    (db.prepare('SELECT id, kind, as_of AS asOf, options_json AS options, file_path AS filePath, created_at AS createdAt FROM deliverables WHERE student_id = ? ORDER BY id DESC LIMIT 20').all(sid) as unknown as { id: number; kind: string; asOf: number; options: string; filePath: string; createdAt: string }[]).map((d) => ({ ...d, exists: existsSync(d.filePath) }))
  )
}
