// 새 버전 알림. 앱을 켜면 깃허브 공개 릴리스에서 최신 버전 번호만 묻고(보내는 것은 없다),
// 교사가 [지금 설치]를 누를 때만 설치 파일을 받아 크기·sha256 을 확인한 뒤 설치 프로그램을 띄우고 앱을 닫는다.
// 학생 자료나 설정은 어디로도 보내지 않는다. 확인이 실패하면 조용히 넘어간다.
import { createHash } from 'node:crypto'
import { createWriteStream, mkdirSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { app, ipcMain, shell, type BrowserWindow } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import { getSettings } from './db'
import { toUpdateInfo, type GhRelease, type UpdateInfo, type UpdateProgress } from '@core/update'

export type { UpdateInfo, UpdateProgress }

const REPO = 'pcd0822/saenggibu-roadmap'
const API = `https://api.github.com/repos/${REPO}/releases/latest`
/** 내려받기를 허락하는 주소(깃허브 릴리스 파일과 그 저장소) */
const ALLOWED_HOSTS = ['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']

const allowed = (u: string): boolean => {
  try {
    const url = new URL(u)
    return url.protocol === 'https:' && ALLOWED_HOSTS.includes(url.hostname)
  } catch {
    return false
  }
}

async function fetchLatest(): Promise<GhRelease | null> {
  // 개발 중 화면 확인용 가짜 릴리스(설치본에서는 쓰지 않는다)
  if (!app.isPackaged && process.env.SGB_FAKE_UPDATE) return JSON.parse(await readFile(process.env.SGB_FAKE_UPDATE, 'utf8')) as GhRelease
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 5000)
  try {
    const r = await fetch(API, { signal: ctl.signal, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'saenggibu-roadmap' } })
    if (!r.ok) return null
    return (await r.json()) as GhRelease
  } finally {
    clearTimeout(t)
  }
}

export function registerUpdater(db: DatabaseSync, win: () => BrowserWindow | null): void {
  let info: UpdateInfo | null = null
  let ctl: AbortController | null = null
  const send = (ch: string, v: unknown): void => win()?.webContents.send(ch, v)

  async function check(): Promise<UpdateInfo | null> {
    try {
      const rel = await fetchLatest()
      info = rel ? toUpdateInfo(rel, app.getVersion()) : null
    } catch {
      info = null
    }
    return info
  }

  ipcMain.handle('update:check', () => check())
  ipcMain.handle('update:openNotes', () => {
    if (info && allowed(info.notesUrl)) void shell.openExternal(info.notesUrl)
  })
  ipcMain.handle('update:cancel', () => ctl?.abort())
  ipcMain.handle('update:install', async () => {
    const a = info?.asset
    if (!a) return { ok: false, message: '설치 파일을 찾지 못했습니다. 브라우저로 받아 주세요.' }
    if (!allowed(a.url)) return { ok: false, message: '허용하지 않은 주소입니다.' }
    const dir = join(app.getPath('temp'), 'saenggibu-roadmap-update')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, a.name)
    ctl = new AbortController()
    try {
      const r = await fetch(a.url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'saenggibu-roadmap' } })
      if (!r.ok || !r.body || !allowed(r.url)) throw new Error(`내려받지 못했습니다(${r.status})`)
      const total = Number(r.headers.get('content-length')) || a.size
      const hash = createHash('sha256')
      const out = createWriteStream(file)
      let received = 0
      let last = 0
      const reader = r.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        hash.update(value)
        received += value.length
        if (!out.write(value)) await new Promise<void>((ok) => out.once('drain', () => ok()))
        if (Date.now() - last > 150) {
          last = Date.now()
          send('update:progress', { state: 'downloading', received, total } satisfies UpdateProgress)
        }
      }
      await new Promise<void>((ok, bad) => out.end((e?: Error | null) => (e ? bad(e) : ok())))
      if (received !== a.size) throw new Error('받은 파일 크기가 맞지 않습니다')
      if (a.sha256 && hash.digest('hex') !== a.sha256) throw new Error('파일 확인값(sha256)이 맞지 않습니다')
      send('update:progress', { state: 'starting' } satisfies UpdateProgress)
      const child = spawn(file, [], { detached: true, stdio: 'ignore' })
      child.unref()
      setTimeout(() => app.quit(), 800)
      return { ok: true }
    } catch (e) {
      rmSync(file, { force: true })
      const message = ctl?.signal.aborted ? '멈췄습니다' : e instanceof Error ? e.message : String(e)
      return { ok: false, message }
    } finally {
      ctl = null
    }
  })

  // 켤 때 한 번(3초 뒤). 설정에서 끌 수 있다
  setTimeout(() => {
    if (!getSettings(db).checkUpdates) return
    void check().then((u) => u && send('update:available', u))
  }, 3000)
}
