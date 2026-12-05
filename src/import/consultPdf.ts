// 컨설팅 PDF(생기부ON 리포트) 해석. 쪽 제목(위 왼쪽 12pt)으로 절을 가리고, 표는 글자 좌표로 읽는다.
// 결과는 '확인 전 초안'이다. 교사가 확인 화면에서 고친 뒤에만 저장한다.
// 리포트가 이미 제시한 진단(역량 점수)은 원본 진단으로 따로 둔다.
import type { Area, Curriculum, OriginalDiagnosis } from '@shared/types'

export interface PdfItem {
  str: string
  x: number
  y: number
  fontSize: number
}

export interface DraftRecord {
  termIndex: number
  area: Area
  subject: string | null
  text: string
  competencies: string[] // 리포트의 평가역량 표시(학·진·공)
  sourceRef: string
  gradeOnly: boolean // 리포트가 학년만 알려 줌(학기는 추정)
}

export interface DraftGrade {
  termIndex: number
  subject: string
  subjectGroup: string
  credits: number
  rawScore: number | null
  mean: number | null
  stdDev: number | null
  achievement: string | null
  enrolled: number | null
  rank: number | null
  sourceRef: string
}

export interface ImportDraft {
  fileName: string
  pageCount: number
  curriculum: Curriculum
  maskedName: string | null
  schoolName: string | null
  original: OriginalDiagnosis
  grades: DraftGrade[]
  records: DraftRecord[]
  warnings: string[]
}

const AREA_BY_TITLE: [RegExp, Area][] = [
  [/^자율\s*활동$/, '자율'],
  [/^동아리\s*활동$/, '동아리'],
  [/^진로\s*활동$/, '진로'],
  [/^세부\s*능력\s*및\s*특기\s*사항$/, '교과세특'],
  [/^행동\s*특성\s*및\s*종합\s*의견$/, '행동특성']
]

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim()

export function pageTitle(items: PdfItem[]): string {
  const t = items.filter((i) => i.y > 790 && i.fontSize >= 11.5 && i.x > 40 && i.x < 80 && i.str.trim())
  return norm(t.map((i) => i.str).join(' '))
}

/** 같은 줄(높이 차 3pt 이내) 묶기 */
function rows(items: PdfItem[]): PdfItem[][] {
  const sorted = items.filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
  const out: PdfItem[][] = []
  for (const it of sorted) {
    const last = out[out.length - 1]
    if (last && Math.abs(last[0].y - it.y) <= 3) last.push(it)
    else out.push([it])
  }
  return out.map((r) => r.sort((a, b) => a.x - b.x))
}

const num = (s: string | undefined): number | null => {
  if (s == null) return null
  const v = Number(s.replace(/[^\d.\-]/g, ''))
  return s.trim() !== '' && Number.isFinite(v) ? v : null
}

/** 성적표: 머리 줄의 열 위치로 칸을 나눈다. 교과 이름이 두 줄이면 위아래 조각을 합친다. */
export function parseGradeTable(items: PdfItem[], page: number): { grades: DraftGrade[]; creditLabel: string | null } {
  const rs = rows(items)
  const head = rs.find((r) => r.some((i) => norm(i.str) === '학년') && r.some((i) => norm(i.str) === '석차등급'))
  if (!head) return { grades: [], creditLabel: null }
  const cols = head.map((h) => ({ name: norm(h.str), x: h.x }))
  // 교과 이름은 왼쪽으로 길게 나와(두 줄일 때 x 84 무렵) 학기 머리 쪽에 걸친다 → 학기와 과목 머리 사이는 모두 교과
  const sem = cols.find((c) => c.name === '학기')
  const subj = cols.find((c) => c.name === '과목')
  const colOf = (x: number): string => {
    if (sem && subj && x > sem.x + 18 && x < subj.x - 20) return '교과'
    let best = cols[0]
    for (const c of cols) if (c.x - 12 <= x) best = c
    return best.name
  }
  const creditLabel = cols.find((c) => /단위|학점/.test(c.name))?.name ?? null
  const out: DraftGrade[] = []
  const below = rs.filter((r) => r[0].y < head[0].y - 5)
  for (const r of below) {
    const cells: Record<string, string> = {}
    for (const it of r) cells[colOf(it.x)] = norm((cells[colOf(it.x)] ?? '') + ' ' + it.str)
    const grade = num(cells['학년'])
    const sem = num(cells['학기'])
    if (!grade || !sem || grade > 3 || sem > 2 || !cells['과목']) continue
    // 교과 이름이 두 줄이면 위아래(±8pt) 조각이 따로 잡힌다 → 교과 열 조각을 위에서 아래로 모두 잇는다
    const frag = items
      .filter((i) => i.str.trim() && Math.abs(i.y - r[0].y) <= 8 && colOf(i.x) === '교과')
      .sort((a, b) => b.y - a.y)
    const group = frag.length > 1 ? frag.map((i) => i.str.trim()).join('') : (cells['교과'] ?? '')
    out.push({
      termIndex: (grade - 1) * 2 + sem,
      subject: cells['과목'],
      subjectGroup: group || '기타',
      credits: num(cells[creditLabel ?? '단위수']) ?? 0,
      rawScore: num(cells['원점수']),
      mean: num(cells['과목평균']),
      stdDev: num(cells['표준편차']),
      achievement: cells['성취도'] ?? null,
      enrolled: num(cells['수강자수']),
      rank: num(cells['석차등급']),
      sourceRef: `PDF ${page}쪽`
    })
  }
  return { grades: out, creditLabel }
}

/** '학년 / 문장 / 평가역량' 표: 학년 표시(왼쪽)마다 가까운 문장 줄과 역량 표시를 모은다. 표 아래 AI 설명 문단은 버린다. */
export function parseSentenceTable(items: PdfItem[], page: number, area: Area): Omit<DraftRecord, 'termIndex' | 'gradeOnly'>[] & { grade?: number }[] {
  const head = items.find((i) => norm(i.str) === '문장')
  const headY = head ? head.y : null
  if (headY == null) return []
  const below = items.filter((i) => i.y < headY - 5 && i.str.trim())
  const labels = below.filter((i) => i.x < 55 && /^[1-3](학년)?$/.test(norm(i.str)))
  const lines = below.filter((i) => i.x >= 58 && i.x < 82)
  const marks = below.filter((i) => i.x > 480 && /^[학진공]$/.test(norm(i.str)))
  const out: (Omit<DraftRecord, 'termIndex' | 'gradeOnly'> & { grade: number })[] = []
  for (const lab of labels.sort((a, b) => b.y - a.y)) {
    const mine = lines.filter((l) => {
      const d = Math.abs(l.y - lab.y)
      return d <= 16 && labels.every((o) => o === lab || Math.abs(l.y - o.y) >= d)
    })
    if (!mine.length) continue
    const text = mine
      .sort((a, b) => b.y - a.y)
      .map((l) => l.str.trim())
      .join(' ')
    out.push({
      grade: Number(norm(lab.str)[0]),
      area,
      subject: null,
      text: norm(text),
      competencies: marks.filter((m) => Math.abs(m.y - lab.y) <= 8).map((m) => norm(m.str)),
      sourceRef: `PDF ${page}쪽`
    })
  }
  return out
}

/** 역량 점수 쪽: 오른쪽 위 "NN.NN점"(역량마다 100점 만점). 없으면 "/100점" 다음 숫자 */
export function parseScore(items: PdfItem[]): number | null {
  const top = items.find((i) => i.x > 470 && i.y > 690 && i.y < 790 && /^\d{1,3}(\.\d+)?\s*점$/.test(i.str.trim()))
  if (top) {
    const v = parseFloat(top.str)
    if (v <= 100) return v
  }
  const rs = rows(items)
  const i = rs.findIndex((r) => r.some((x) => /\/\s*100\s*점/.test(x.str)))
  if (i < 0) return null
  for (const r of rs.slice(i, i + 3)) {
    for (const it of r) {
      const m = it.str.match(/^(\d{1,3}(?:\.\d+)?)$/)
      if (m && Number(m[1]) <= 100) return Number(m[1])
    }
  }
  return null
}

/** 학년만 아는 기록의 학기: 그 학년에서 성적이 있는 마지막 학기(없으면 2학기) */
export function termForGrade(grade: number, lastGradeTerm: number): number {
  const second = grade * 2
  if (lastGradeTerm >= second) return second
  if (lastGradeTerm === second - 1) return second - 1
  return second
}

export function parseConsultPdf(fileName: string, pages: PdfItem[][]): ImportDraft {
  const warnings: string[] = []
  const grades: DraftGrade[] = []
  const raw: (Omit<DraftRecord, 'termIndex' | 'gradeOnly'> & { grade: number })[] = []
  const original: OriginalDiagnosis = { academic: null, career: null, community: null, type: null, sourceRef: null }
  const scorePages: number[] = []
  let creditLabel: string | null = null
  let maskedName: string | null = null
  let schoolName: string | null = null
  let allText = ''

  pages.forEach((items, idx) => {
    const p = idx + 1
    const title = pageTitle(items)
    const text = items.map((i) => i.str).join(' ')
    allText += ' ' + text
    if (/^학적$/.test(title)) {
      maskedName = text.match(/([가-힣]\*{1,3})/)?.[1] ?? null
      schoolName = text.match(/([가-힣]{2,12}(?:여자|남자)?고등학교)/)?.[1] ?? null // check-data: 허용
    }
    if (/^학업\s*역량\s*점수$/.test(title)) ((original.academic = parseScore(items)), scorePages.push(p))
    if (/^진로\s*역량\s*점수$/.test(title)) ((original.career = parseScore(items)), scorePages.push(p))
    if (/^공동체\s*역량\s*점수$/.test(title)) ((original.community = parseScore(items)), scorePages.push(p))
    if (items.some((i) => norm(i.str) === '석차등급')) {
      const g = parseGradeTable(items, p)
      grades.push(...g.grades)
      creditLabel ??= g.creditLabel
    }
    const area = AREA_BY_TITLE.find(([re]) => re.test(title))?.[1]
    if (area) raw.push(...(parseSentenceTable(items, p, area) as (Omit<DraftRecord, 'termIndex' | 'gradeOnly'> & { grade: number })[]))
  })

  if (scorePages.length) original.sourceRef = `PDF ${scorePages.join('·')}쪽`
  const lastGradeTerm = grades.reduce((m, g) => Math.max(m, g.termIndex), 0)
  const records: DraftRecord[] = raw.map(({ grade, ...r }) => ({ ...r, termIndex: termForGrade(grade, lastGradeTerm), gradeOnly: true }))
  const curriculum: Curriculum = /2022\s*개정/.test(allText) || creditLabel === '학점수' || creditLabel === '학점' ? '2022' : '2015'

  if (!pages.some((items) => pageTitle(items))) warnings.push('쪽 제목을 찾지 못했습니다. 생기부ON 리포트가 아니거나 그림으로 된 PDF일 수 있습니다.')
  if (!grades.length) warnings.push('성적표를 찾지 못했습니다. 성적은 직접 입력하거나 CSV 로 넣어 주세요.')
  if (!records.length) warnings.push('영역별 문장을 찾지 못했습니다. 기록은 붙여넣기로 넣어 주세요.')
  if (records.length) warnings.push('리포트는 기록을 학년 단위로만 알려 줍니다. 학기는 성적이 있는 마지막 학기로 넣었으니 확인해 주세요.')
  if (records.some((r) => r.area === '교과세특')) warnings.push('세특 문장에는 과목 이름이 없습니다. 과목을 골라 주세요.')
  if (original.academic == null || original.career == null || original.community == null) warnings.push('역량 점수 일부를 읽지 못했습니다(그림 안의 숫자일 수 있음). 원본 진단을 직접 넣어 주세요.')

  return { fileName, pageCount: pages.length, curriculum, maskedName, schoolName, original, grades, records, warnings }
}

/** unpdf 로 쪽별 글자 조각(좌표 포함)을 얻는다 */
export async function readPdfItems(data: Uint8Array): Promise<PdfItem[][]> {
  const { extractTextItems, getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(data)
  const { items } = await extractTextItems(pdf)
  return items.map((page) => page.map((i) => ({ str: i.str, x: i.x, y: i.y, fontSize: i.fontSize })))
}
