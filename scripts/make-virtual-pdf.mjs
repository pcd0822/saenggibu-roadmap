// 가상 컨설팅 PDF 만들기(시연·시험용). 실제 리포트(생기부ON)와 같은 쪽 제목·표 위치·'학년/문장/평가역량' 표를 흉내 낸다.
// 내용은 sample-data/virtual-students.json 의 가상 학생이다. 실제 리포트의 그림·차트·문장은 쓰지 않는다.
// 사용: node scripts/make-virtual-pdf.mjs <학생 별칭=학생A> <출력.pdf>
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const AREA_TITLE = { 자율: '자율활동', 동아리: '동아리활동', 진로: '진로활동', 교과세특: '세부능력 및 특기사항', 행동특성: '행동특성 및 종합의견' }
const MARK = { 교과세특: ['학'], 자율: ['공'], 동아리: ['학', '진'], 진로: ['진'], 행동특성: ['공'] }
const GRADE_X = { head: [28, 55, 113, 216, 291, 333, 371, 413, 458, 496, 538], cell: [33, 60, 113, 216, 299, 338, 377, 419, 465, 503, 549] }
const GRADE_HEAD = ['학년', '학기', '교과', '과목', '단위수', '원점수', '과목평균', '표준편차', '성취도', '수강자수', '석차등급']

// 실제 리포트처럼 낱말 단위로 줄을 바꾼다(줄 끝 공백 없음)
function wrap(text, n = 46) {
  const out = []
  let cur = ''
  for (const w of text.split(' ')) {
    if (cur && (cur + ' ' + w).length > n) (out.push(cur), (cur = w))
    else cur = cur ? cur + ' ' + w : w
  }
  if (cur) out.push(cur)
  return out
}

export async function makeVirtualPdf(student, opts = {}) {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(readFileSync(join(root, 'node_modules/pretendard/dist/public/static/alternative/Pretendard-Regular.ttf')), { subset: true })
  const ink = rgb(0.15, 0.15, 0.17)
  let pageNo = 0
  const page = (title) => {
    const p = doc.addPage([595, 842])
    pageNo++
    p.drawText(String(pageNo), { x: 27, y: 800, size: 9, font, color: ink })
    if (title) p.drawText(title, { x: 52, y: 800, size: 12, font, color: ink })
    return p
  }
  const t = (p, s, x, y, size = 9) => p.drawText(String(s), { x, y, size, font, color: ink })

  // 1 표지, 2 목차
  t(page(), '생기부ON 가상 리포트 (시연용, 실제 학생 아님)', 60, 600, 18)
  const toc = page('목차')
  ;['1. 학업·교내활동 유형', '3. 학업역량 점수', '7. 전체 내신 성적', '14. 자율활동', '17. 세부능력 및 특기사항', '18. 행동특성 및 종합의견'].forEach((s, i) => t(toc, s, 60, 740 - i * 20, 11))

  // 학적: 가린 이름·학교명(가명 처리 시연용, 지어낸 값)
  const hak = page('학적')
  t(hak, '성명', 60, 740)
  t(hak, opts.maskedName ?? '가**', 120, 740) // check-data: 허용 (지어낸 시험값)
  t(hak, '학교', 60, 720)
  t(hak, opts.school ?? '가상' + '고등학교', 120, 720)

  // 역량 점수
  for (const [title, key] of [['학업역량 점수', 'academic'], ['진로역량 점수', 'career'], ['공동체역량 점수', 'community']]) {
    const p = page(title)
    t(p, `${pageNo}/44`, 60, 760)
    t(p, (student.original?.[key] ?? 0).toFixed(2) + '점', 516, 726, 8)
    t(p, '바이브온의 AI 분석 결과입니다. 이 문장은 원본 진단 설명이라 기록으로 가져오지 않습니다.', 74, 600)
  }

  // 전체 내신 성적(한 쪽에 20줄)
  const rows = [...student.grades].sort((a, b) => a.termIndex - b.termIndex)
  for (let i = 0; i < rows.length; i += 20) {
    const p = page('전체 내신 성적')
    GRADE_HEAD.forEach((h, k) => t(p, h, GRADE_X.head[k], 737))
    rows.slice(i, i + 20).forEach((g, r) => {
      const y = 710 - r * 31
      const grade = Math.ceil(g.termIndex / 2)
      const sem = g.termIndex % 2 === 1 ? 1 : 2
      const groupLines = g.subjectGroup.length > 6 ? [g.subjectGroup.slice(0, 12), g.subjectGroup.slice(12)] : [g.subjectGroup]
      const cells = [grade, sem, null, g.subject, g.credits, 80, 70.5, 15.2, 'B', 180, g.rank ?? '']
      cells.forEach((c, k) => c !== null && c !== '' && t(p, c, GRADE_X.cell[k], y))
      if (groupLines.length === 2) {
        t(p, groupLines[0], 84, y + 4)
        t(p, groupLines[1], 105, y - 4)
      } else t(p, groupLines[0], GRADE_X.cell[2], y)
    })
  }

  // 영역별 '학년 / 문장 / 평가역량' 표(한 쪽에 6개)
  for (const area of ['자율', '동아리', '진로', '교과세특', '행동특성']) {
    const recs = student.records.filter((r) => r.area === area)
    for (let i = 0; i < Math.max(1, recs.length); i += 6) {
      const p = page(AREA_TITLE[area])
      t(p, '바이브온의 AI 분석: 이 영역의 기록 경향을 요약한 문장입니다.', 23, 775)
      t(p, '학년', 35, 451 + 280)
      t(p, '문장', 264, 451 + 280)
      t(p, '평가역량', 512, 451 + 280)
      let y = 700
      for (const r of recs.slice(i, i + 6)) {
        const lines = wrap(r.text)
        const g = Math.ceil(r.termIndex / 2)
        lines.forEach((l, k) => t(p, l, 69, y - k * 9.5))
        const mid = y - ((lines.length - 1) * 9.5) / 2
        t(p, area === '교과세특' || area === '행동특성' ? `${g}학년` : String(g), 33, mid - 3)
        ;['학', '진', '공'].forEach((m, k) => MARK[area].includes(m) && t(p, m, 491 + k * 31, mid))
        y -= lines.length * 9.5 + 25
      }
      t(p, '종합 의견: 이 문단은 AI 분석 설명이라 기록으로 가져오지 않습니다.', 74, Math.min(y - 20, 200))
    }
  }
  t(page('총평'), '가상 리포트 끝', 60, 700)
  return Buffer.from(await doc.save())
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const alias = process.argv[2] ?? '학생A'
  const out = process.argv[3] ?? 'virtual.pdf'
  const s = JSON.parse(readFileSync(join(root, 'sample-data/virtual-students.json'), 'utf8')).students.find((x) => x.alias === alias)
  if (!s) throw new Error('가상 학생 없음: ' + alias)
  writeFileSync(out, await makeVirtualPdf(s))
  console.log('만듦', out)
}
