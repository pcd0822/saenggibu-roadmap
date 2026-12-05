// 빌드한 앱을 Playwright 로 띄워 핵심 화면을 캡처한다. 가상 데이터만 쓰며, 사용자 앱 데이터와 분리된 임시 폴더를 쓴다.
// 사용: npm run build && node scripts/screenshots.mjs [출력폴더=docs/screenshots] [접두어=]
import { _electron as electron } from 'playwright'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { makeVirtualPdf } from './make-virtual-pdf.mjs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const outDir = resolve(process.argv[2] ?? 'docs/screenshots')
const prefix = process.argv[3] ?? ''
mkdirSync(outDir, { recursive: true })
const dataDir = mkdtempSync(join(tmpdir(), 'sgb-shots-'))

const app = await electron.launch({ args: ['.'], env: { ...process.env, SGB_DATA_DIR: dataDir } })
const errors = []
try {
  const win = await app.firstWindow()
  win.on('pageerror', (e) => errors.push(String(e)))
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900))
  await win.waitForSelector('.dialog[open]')
  const shot = async (name) => {
    await win.waitForTimeout(250)
    await win.screenshot({ path: join(outDir, `${prefix}${name}.png`) })
    console.log('캡처', `${prefix}${name}.png`)
  }

  await shot('00-first-run')
  await win.click('.dialog-foot .btn.primary')
  await win.waitForSelector('.student-row.selected')
  await shot('01-students-diagnose')

  await win.keyboard.press('Control+2')
  await win.click('.piece >> nth=2')
  await shot('02-storymap')

  await win.selectOption('.asof select', '4')
  await shot('03-storymap-asof-2-2')

  await win.click('.tab >> nth=1')
  await shot('04-competency')

  await win.keyboard.press('Control+4')
  await shot('05-guidebook-preview')

  await win.keyboard.press('Control+3')
  await shot('06-counsel')

  // 자료 폴더: 저장소의 가상 자료 폴더를 지정하고 읽힌다
  const ref = resolve('sample-data/reference')
  await win.evaluate(async (dir) => {
    await window.api.setSettings({ referenceFolder: dir })
  }, ref)
  await win.click('.side-link >> text=자료 폴더')
  await win.evaluate(() => window.api.folderChanged())
  await win.click('.side-link >> text=자료 폴더')
  await win.waitForSelector('.docs tbody tr')
  await shot('07-library')

  await win.fill('.library input.grow', '활동우수형 서류')
  await win.click('.library form.row .btn')
  await win.click('.hit >> nth=0')
  await shot('08-library-search')

  await win.click('.side-link >> text=설정')
  await win.waitForSelector('.dialog[open]')
  await win.click('.radios label >> nth=1')
  await win.evaluate(() => document.querySelector('.ai-settings')?.scrollIntoView())
  await shot('09-settings-ai')
  await win.keyboard.press('Escape')

  // PDF 가져오기: 가상 PDF(학생C 내용)를 임시 폴더에 만들고, 파일 고르기 창을 그 경로로 대신한다
  const seed = JSON.parse(readFileSync('sample-data/virtual-students.json', 'utf8')).students
  const pdfPath = join(dataDir, '가상_컨설팅.pdf')
  writeFileSync(pdfPath, await makeVirtualPdf(seed.find((x) => x.alias === '학생C')))
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
  }, pdfPath)
  await win.click('.side-link >> text=PDF 가져오기')
  await win.waitForSelector('.editor')
  await shot('10-import-basic')
  await win.click('.editor .tab >> nth=1')
  await shot('11-import-records')
  await win.click('.editor .tab >> nth=2')
  await shot('12-import-grades')
  await win.click('.editor .tab >> nth=0')
  await win.fill('.form-grid input >> nth=1', '소프트웨어 개발자')
  await win.click('.editor-head .btn.primary')
  await win.waitForSelector('.editor', { state: 'detached' })
  await shot('13-imported-student')
} finally {
  await app.close()
  rmSync(dataDir, { recursive: true, force: true })
}
if (errors.length) {
  console.error('화면 오류:', errors)
  process.exit(1)
}
