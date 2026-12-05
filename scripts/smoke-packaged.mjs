// 설치본(release/win-unpacked) 연기 시험: 켜지는지, 시연 자료 폴더를 찾는지, PDF 저장(asar 안 글꼴)이 되는지.
// 사용: node scripts/smoke-packaged.mjs <내보낼 폴더>
import { _electron as electron } from 'playwright'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const exe = resolve('release/win-unpacked/생기부 로드맵.exe')
const out = resolve(process.argv[2] ?? mkdtempSync(join(tmpdir(), 'sgr-out-')))
const dataDir = mkdtempSync(join(tmpdir(), 'sgr-smoke-'))
const app = await electron.launch({ executablePath: exe, env: { ...process.env, SGB_DATA_DIR: dataDir } })
const errors = []
try {
  const win = await app.firstWindow()
  win.on('pageerror', (e) => errors.push(String(e)))
  await win.waitForSelector('.dialog')
  await win.click('.dialog .btn >> text=시연용 가상 자료 쓰기')
  await win.click('.dialog .btn.primary')
  await win.click('.student-row >> nth=1')
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = async (a, b) => ({ canceled: false, filePath: dir + '/' + String((b ?? a).defaultPath).split(/[\\/]/).pop() })
  }, out)
  await win.keyboard.press('Control+3')
  await win.click('.counsel-grid .btn.primary')
  for (let k = 0; k < 60 && !readdirSync(out).some((f) => f.endsWith('.pdf')); k++) await win.waitForTimeout(500)
  await win.click('.side-link >> text=자료 폴더')
  await win.waitForFunction(() => document.querySelectorAll('.docs tbody tr').length > 3, null, { timeout: 30000 })
  const docs = await win.locator('.docs tbody tr').count()
  const pdf = readdirSync(out).find((f) => f.endsWith('.pdf'))
  console.log(JSON.stringify({ docs, pdf, pdfBytes: pdf ? statSync(join(out, pdf)).size : 0, errors }))
} finally {
  await app.close()
  rmSync(dataDir, { recursive: true, force: true })
}
