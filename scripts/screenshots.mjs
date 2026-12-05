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

  // 연결도: 교과 융합형 학생E, 연결선 하나를 눌러 두 원문 보기
  await win.click('.student-row >> text=학생E')
  await win.keyboard.press('Control+2')
  await win.click('.tab >> nth=0')
  await win.waitForSelector('.sm-links path.lk')
  await win.hover('.piece >> nth=3')
  await shot('14-storymap-links')
  await win.evaluate(() => document.querySelector('.sm-links .lk-hit')?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await win.mouse.move(5, 5)
  await shot('15-storymap-link-evidence')
  // 카드를 눌러 선택 고정: 고른 카드와 바로 이어진 카드만 선명하게
  await win.click('.piece >> nth=3')
  await win.waitForSelector('.storymap.has-sel')
  await win.mouse.move(5, 5)
  await shot('15b-storymap-select')
  await win.keyboard.press('Escape')
  await win.waitForSelector('.storymap.has-sel', { state: 'detached' })

  // 역량 진단: 수준을 고치면 까닭 입력 줄이 열린다
  await win.click('.tab >> nth=1')
  const lv = win.locator('select.level').nth(2)
  await lv.selectOption((await lv.inputValue()) === '보완' ? '보통' : '보완')
  await win.fill('.pending-row input', '동아리 측정 기록을 1년 동안 이어 감')
  await shot('16-competency-edit')
  await win.click('.pending-row .btn.primary')
  await win.click('.table.items .link-btn.small >> nth=2')
  await win.evaluate(() => document.querySelector('.history')?.scrollIntoView({ block: 'end' }))
  await shot('17-competency-history')

  // 입결 확인: 자료에서 뽑고, 소프트웨어·컴퓨터 줄만 확인한다(나머지는 미확인으로 남김)
  await win.click('.side-link >> text=자료 폴더')
  await win.click('.cutoff-review .btn >> text=입결 자료에서 뽑기')
  await win.waitForSelector('.edit-table.cutoffs tbody tr td input[type=checkbox]')
  await win.fill('.cutoff-review input.field', '컴퓨터')
  await win.click('.edit-table.cutoffs thead input[type=checkbox]')
  await win.click('.cutoff-review .btn.primary')
  await win.fill('.cutoff-review input.field', '')
  await win.evaluate(() => document.querySelector('.cutoff-review')?.scrollIntoView())
  await shot('18-cutoff-review')

  // 설계: 성적 상승형 학생C, 기준 시점 2학년 2학기
  await win.click('.student-row >> text=학생C')
  await win.selectOption('.asof select', '4')
  await win.keyboard.press('Control+2')
  await win.click('.tab >> nth=2')
  await win.waitForSelector('.ideas .idea')
  await shot('19-design')
  await win.evaluate(() => document.querySelector('.positions')?.scrollIntoView({ block: 'center' }))
  await shot('20-design-positions')

  // 로드맵: 담을 거리 두 개를 담는다
  await win.click('.tab >> nth=3')
  await win.click('.pool .btn >> nth=0')
  await win.click('.pool .btn >> nth=0')
  await win.waitForSelector('.rm-card')
  await shot('21-roadmap')

  // 상담: 일지 하나를 쓰고 상담 카드를 PDF 로 저장(저장 창은 내보낼 폴더로 대신)
  const exportDir = process.argv[4] ?? dataDir
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = async (a, b) => {
      const name = String((b ?? a).defaultPath).split(/[\\/]/).pop()
      return { canceled: false, filePath: dir + '/' + name }
    }
  }, exportDir)
  if (await win.locator('[aria-label="근거 보기 닫기"]').count()) await win.click('[aria-label="근거 보기 닫기"]')
  await win.keyboard.press('Control+3')
  await win.waitForSelector('.counsel-grid iframe')
  await win.click('.counsel-log .btn >> text=새 일지')
  await win.fill('.log-form textarea >> nth=0', '정보 과목에서 정렬 알고리즘 비교가 가장 재미있었다고 함. 수학 성적이 오른 까닭은 문제 풀이 기록장.')
  await win.fill('.log-form textarea >> nth=1', '3학년 1학기 인공지능 수학에서 탐구 하나 진행')
  await win.fill('.log-form textarea >> nth=2', ['관련 도서 한 권 고르기', '탐구 질문 한 문장으로 쓰기'].join('\n'))
  await win.click('.log-links .check >> nth=0')
  await win.click('.log-form .btn.primary')
  await win.waitForSelector('.log-list li')
  await win.waitForTimeout(400)
  await shot('22-counsel')
  await win.click('.counsel-grid .btn.primary >> text=PDF로 저장')
  await win.waitForSelector('.toast-act')

  // 콘텐츠: 가이드북 PDF·PPTX, 학습지 PDF, 문구 고치기
  await win.keyboard.press('Control+4')
  await win.waitForSelector('.content-main iframe')
  await win.waitForTimeout(400)
  await shot('23-guidebook')
  await win.click('.content-bar .btn.primary')
  await win.waitForSelector('.made li >> nth=1')
  await win.click('.content-bar .btn >> text=PPTX로 저장')
  await win.waitForSelector('.made li >> nth=2')
  await win.click('.content-bar .seg button >> nth=1')
  await win.waitForTimeout(400)
  await shot('24-worksheet')
  await win.click('.content-bar .btn.primary')
  await win.waitForSelector('.made li >> nth=3')
  await win.click('.content-bar .btn >> text=문구 고치기')
  await win.waitForSelector('.modal.tmpl')
  await shot('25-templates')
  await win.keyboard.press('Escape')

  // 설정 › 자료 관리, 화면 잠금(PIN)
  await win.click('.side-link >> text=설정')
  await win.waitForSelector('.danger-zone')
  await win.fill('.setting input[aria-label="새 PIN"]', '2468')
  await win.click('.setting .btn >> text=PIN 정하기')
  await win.waitForSelector('.setting .btn >> text=PIN 바꾸기')
  await win.evaluate(() => document.querySelector('.danger-zone')?.scrollIntoView({ block: 'end' }))
  await shot('26-settings-data')
  await win.keyboard.press('Control+l')
  await win.waitForSelector('.lock')
  await win.fill('.lock input', '1111')
  await win.click('.lock .btn')
  await win.waitForSelector('.lock-err')
  await shot('27-lock')
  await win.fill('.lock input', '2468')
  await win.click('.lock .btn')
  await win.waitForSelector('.lock', { state: 'detached' })
} finally {
  await app.close()
  rmSync(dataDir, { recursive: true, force: true })
}
if (errors.length) {
  console.error('화면 오류:', errors)
  process.exit(1)
}
