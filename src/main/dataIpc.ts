// 자료 관리 IPC: 연구용 소요 시간 CSV, 암호 백업·복원, 모든 자료 지우기, 화면 잠금 PIN.
// 복원·지우기는 DB 를 닫은 채 해야 하므로 표시 파일을 남기고 앱을 다시 켠 뒤, DB 를 열기 전에 처리한다.
import { app, dialog, ipcMain, type BrowserWindow } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { decryptBackup, encryptBackup, hashPin, summarizeTimings, timingsCsv, verifyPin, checkPassword } from './backup'

const DB = 'saenggibu.db'
const RESTORE = 'saenggibu.restore.db'
const WIPE = 'wipe.flag'

/** 앱을 켤 때 DB 를 열기 전에 부른다: 기다리는 복원·지우기를 처리한다. */
export function applyPending(dir: string): string | null {
  const dbFiles = [DB, DB + '-wal', DB + '-shm'].map((f) => join(dir, f))
  if (existsSync(join(dir, WIPE))) {
    for (const f of [...dbFiles, join(dir, 'keys.json'), join(dir, RESTORE)]) rmSync(f, { force: true })
    rmSync(join(dir, WIPE), { force: true })
    return 'wiped'
  }
  if (existsSync(join(dir, RESTORE))) {
    for (const f of dbFiles) rmSync(f, { force: true })
    renameSync(join(dir, RESTORE), join(dir, DB))
    return 'restored'
  }
  return null
}

const relaunch = (): void => {
  app.relaunch()
  app.exit(0)
}

export function registerDataIpc(db: DatabaseSync, getWin: () => BrowserWindow | null): void {
  const dir = (): string => app.getPath('userData')
  const parent = (): BrowserWindow | undefined => getWin() ?? undefined
  const timingRows = (): { session_id: string; step: string; started_at: string; ended_at: string | null; seconds: number | null }[] =>
    db.prepare('SELECT session_id, step, started_at, ended_at, seconds FROM process_timings ORDER BY id').all() as never

  ipcMain.handle('data:timingSummary', () => {
    const rows = timingRows()
    return { sessions: new Set(rows.map((r) => r.session_id)).size, steps: summarizeTimings(rows) }
  })
  ipcMain.handle('data:timingsCsv', async () => {
    const d = new Date()
    const name = `단계소요시간_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`
    const opts = { title: '단계별 소요 시간 저장', defaultPath: join(app.getPath('documents'), name), filters: [{ name: 'CSV', extensions: ['csv'] }] }
    const w = parent()
    const r = w ? await dialog.showSaveDialog(w, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return null
    writeFileSync(r.filePath, timingsCsv(timingRows()), 'utf8')
    return { path: r.filePath }
  })

  ipcMain.handle('data:backup', async (_e, pw: string) => {
    checkPassword(pw)
    const d = new Date()
    const name = `생기부로드맵_백업_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.srbak`
    const opts = { title: '암호 백업 저장', defaultPath: join(app.getPath('documents'), name), filters: [{ name: '생기부 로드맵 백업', extensions: ['srbak'] }] }
    const w = parent()
    const r = w ? await dialog.showSaveDialog(w, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return null
    const tmp = join(app.getPath('temp'), `sgr-${randomBytes(6).toString('hex')}.db`)
    try {
      db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`)
      writeFileSync(r.filePath, encryptBackup(readFileSync(tmp), pw))
    } finally {
      rmSync(tmp, { force: true })
    }
    return { path: r.filePath }
  })

  ipcMain.handle('data:restore', async (_e, pw: string) => {
    const opts = { title: '백업 파일 고르기', properties: ['openFile' as const], filters: [{ name: '생기부 로드맵 백업', extensions: ['srbak'] }] }
    const w = parent()
    const r = w ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    const plain = decryptBackup(readFileSync(r.filePaths[0]), pw) // 암호가 틀리면 여기서 멈춘다(지금 자료는 그대로)
    writeFileSync(join(dir(), RESTORE), plain)
    setTimeout(relaunch, 300)
    return { ok: true }
  })

  ipcMain.handle('data:wipeAll', (_e, confirmText: string) => {
    if (confirmText !== '모두 지우기') throw new Error("확인 칸에 '모두 지우기'를 그대로 적어 주세요.")
    writeFileSync(join(dir(), WIPE), new Date().toISOString())
    setTimeout(relaunch, 300)
    return { ok: true }
  })

  // 화면 잠금 PIN(해시만 meta 에)
  const getPin = (): string | null => (db.prepare("SELECT value FROM meta WHERE key = 'lock_pin'").get() as { value: string } | undefined)?.value ?? null
  ipcMain.handle('lock:hasPin', () => getPin() != null)
  ipcMain.handle('lock:setPin', (_e, pin: string | null) => {
    if (pin == null) db.prepare("DELETE FROM meta WHERE key = 'lock_pin'").run()
    else db.prepare("INSERT INTO meta(key, value) VALUES ('lock_pin', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(hashPin(pin))
  })
  let fails = 0
  ipcMain.handle('lock:verify', async (_e, pin: string) => {
    const stored = getPin()
    if (!stored) return true
    if (fails >= 5) await new Promise((res) => setTimeout(res, 3000)) // 여러 번 틀리면 천천히
    const ok = verifyPin(String(pin), stored)
    fails = ok ? 0 : fails + 1
    return ok
  })
}
