// 입결 표 뽑기(코드). 자료 폴더의 '입결' 자료를 읽기만 해서 표 줄을 cutoffs 로 옮긴다.
// 표는 tables.ts 가 '칸 격자'로 읽는다(엑셀 병합 칸 펼침, PDF 는 글자 위치로 줄·열 복원).
// 머리글은 위 칸부터 아래 칸까지 이어 붙인 이름으로 본다: "일반고교과 / 스포츠우수자 70% CUT", "학생부 환산등급 50% Cut".
// 50%·70% 를 뜻하는 열만 컷으로 읽고, '평균'·'최저'·'최고' 같은 다른 열을 컷으로 바꿔 넣지 않는다.
// 컷 열이 없고 '등급' 열 하나만 있을 때는, 안내 글·파일 이름에 한 가지 컷만 적혀 있으면 그 컷으로 읽고 그 사실을 밝힌다.
// 규칙으로 못 읽은 쪽은 '건너뛴 자료'로 모아 두고, 교사가 원하면 AI 로 정리한다(cutoffsAi.ts).
// 뽑은 줄은 모두 미확인(verified=0)이며, 교사가 확인 화면에서 원문과 대조한 뒤에만 비교에 쓰인다.
import type { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import type { Page } from './readers'
import { blocksToText, readLayout, textToBlocks, type LayoutPage } from './tables'
import { inferMeta } from './meta'

export interface CutoffDraft {
  year: number
  university: string
  department: string
  track: string
  quota: number | null
  cut50: number | null
  cut70: number | null
  sourcePage: string | null
  /** 컷으로 읽은 원문 열 이름(예: "50%: 최종등록자 중위") */
  sourceLabel?: string | null
}

/** 규칙으로 읽지 못한 쪽. AI 정리 대상이 된다. */
export interface SkippedPart {
  docId: number
  file: string // 자료 폴더 안 상대 경로
  page: string | null
  reason: string
}

/** 컷이 아닌 통계 열. 이 낱말이 든 열은 50%·70% 로 읽지 않는다. */
const NOT_CUT = /평균|최저|최고|최소|최대|표준\s*편차|경쟁|충원|인원|순위|예비/
const CUT_HINT = /%|퍼센트|백분위|컷|cut|등급|누적/i

/** 머리 칸 글자가 50%·70% 중 무엇을 뜻하는지. 아니면 null */
export function cutKind(label: string): 50 | 70 | null {
  const h = label.replace(/\s+/g, ' ').trim()
  if (!h) return null
  // "평균등급 70% cut"처럼 한 칸에 쌓인 머리글: 'NN% 컷'이 한 가지만 또렷하면 그것을 따른다
  const said = cutsMentioned(h)
  if (said.size === 1 && !/(50|70)\s*%?\s*(컷|cut)\s*(평균|최저|최고)/i.test(h)) return [...said][0]
  if (NOT_CUT.test(h)) return null
  if (/중위|중앙값|중간값|median/i.test(h)) return 50
  const has = (n: string): boolean => new RegExp(`(^|[^\\d.])${n}(?![\\d.])`).test(h) && CUT_HINT.test(h)
  const a = has('50')
  const b = has('70')
  if (a && !b) return 50
  if (b && !a) return 70
  return null
}

const YEAR_IN = /(?<!\d)(20\d{2})(?!\d)/
/** 머리글 위 칸이 전형 이름인가(병합된 위 칸이 전형인 표: "면접", "일반고교과 / 스포츠우수자") */
const TRACKISH = /면접|교과|종합|논술|실기|특기|인재|추천|전형|고교|지역|균형|서류|스포츠|소프트웨어|기회|농어촌|특성화|일반|학업|활동|잠재/
const NOT_TRACK = /등급|점수|성적|환산|등록|합격|지원|경쟁|cut|컷|%|백분위|평균|결과|입학|수시|정시|모집|학년도|구분/i
/** 표 바로 위의 전형 제목: "[수시] 학생부종합(가나인재전형-면접형)", "▷ 학생부교과(지역균형)" */
const HEADING = /^(?:[▷▶■□◆◇◎○•❚]\s*)?(?:\d+(?:-\d+)?\.\s*)?((?:\[[^\]]{1,8}\]\s*)?(?:학생부|논술|실기|특기자|기회균형|지역|고른|농어촌|사회통합|SW|[A-Z가-힣]{1,8}인재)[^※●]{0,40})$/
const SKIP_DEPT = /^(합계|소계|계|전체|평균|총계|총합|합\s*계)$/

const NUM = /^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/
const isYearCell = (x: string): boolean => /^20\d{2}(학년도|년)?$/.test(x)
const isNumCell = (x: string): boolean => NUM.test(x.replace(/\s/g, '')) && !isYearCell(x)
const isDash = (x: string): boolean => /^[-–—－·]$/.test(x)

const num = (s: string | undefined, lo: number, hi: number): number | null => {
  if (!s) return null
  const m = s.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)
  if (!m) return null
  const v = Number(m[0])
  return v >= lo && v <= hi ? v : null
}

/** 이 쪽 글이 입결 숫자를 담고 있어 보이는가(1~9 사이 소수가 셋 이상) */
export function looksLikeCutoffs(text: string): boolean {
  return (text.match(/(?<![\d.])[1-9]\.\d{1,2}(?![\d.])/g) ?? []).length >= 3
}

/** 글 앞부분에 대학 이름이 하나만 나오면 그 이름 */
function uniInText(text: string): string | null {
  const names = new Set([...text.slice(0, 800).matchAll(/([가-힣]{2,10}(?:대학교|교육대학교|과학기술원))/g)].map((m) => m[1]))
  return names.size === 1 ? [...names][0] : null
}

/** 안내 글·파일 이름에 적힌 컷 종류(50·70). "70% 컷", "70%컷", "70% CUT", "70컷" */
function cutsMentioned(text: string): Set<50 | 70> {
  return new Set([...text.matchAll(/(?<![\d.])(50|70)\s*%?\s*(?:컷|cut)/gi)].map((m) => Number(m[1]) as 50 | 70))
}

// ---------- 격자 → 표(머리 줄 + 데이터 줄) ----------

type Kind = 'empty' | 'data' | 'dash' | 'head' | 'title'
function rowKind(r: string[]): Kind {
  const filled = r.filter(Boolean)
  if (!filled.length) return 'empty'
  const nums = filled.filter(isNumCell)
  if (nums.length >= 2 || (nums.some((x) => x.includes('.')) && filled.some((x) => !isNumCell(x) && !isDash(x)))) return 'data'
  if (nums.length || filled.some(isDash)) return 'dash'
  if (new Set(filled).size <= 1 && r.length >= 3) return 'title'
  return 'head'
}

interface Table {
  head: string[][]
  data: string[][]
  title: string[] // 표 위 제목 줄(맥락)
  placed?: boolean // PDF 처럼 병합 머리글을 위치로 이미 펼친 표
}

/** 한 격자에 표가 여러 개면 나눈다. headRows 를 알면(PDF) 그대로 쓴다 */
function splitTables(rows: string[][], headRows?: number): Table[] {
  if (headRows != null) return [{ head: rows.slice(0, headRows), data: rows.slice(headRows).filter((r) => rowKind(r) !== 'empty'), title: [], placed: true }]
  const tables: Table[] = []
  let cur: Table | null = null
  let pend: string[][] = []
  for (const r of rows) {
    const k = rowKind(r)
    if (k === 'data') {
      const between = pend.filter((p) => rowKind(p) === 'head')
      if (cur && !between.length) {
        cur.data.push(r)
        pend = []
        continue
      }
      // 데이터 줄 바로 위의 머리 줄(빈 줄·제목 줄에서 멈춤, 최대 4줄)
      const head: string[][] = []
      let i = pend.length - 1
      while (i >= 0 && head.length < 4 && rowKind(pend[i]) === 'head') head.unshift(pend[i--])
      const title = pend
        .slice(0, i + 1)
        .filter((p) => rowKind(p) !== 'empty')
        .map((p) => [...new Set(p.filter(Boolean))].join(' '))
      cur = { head, data: [r], title }
      tables.push(cur)
      pend = []
    } else if (k === 'dash' && cur && !pend.some((p) => rowKind(p) === 'head')) cur.data.push(r)
    else pend.push(r)
  }
  return tables.filter((t) => t.head.length)
}

/** 열마다 머리글을 위에서 아래로 잇는다. 위 칸이 비고 아래 칸이 있으면 왼쪽 위 칸(병합)을 잇는다 */
function columnLabels(head: string[][], placed = false): { label: string; parts: string[] }[] {
  const n = Math.max(0, ...head.map((r) => r.length))
  const filled = head.map((r, ri) => {
    if (ri === head.length - 1 || placed) return r
    let carry = ''
    return Array.from({ length: n }, (_, j) => {
      const v = (r[j] ?? '').trim()
      if (v) carry = v
      const below = head.slice(ri + 1).some((b) => (b[j] ?? '').trim())
      return v || (below ? carry : '')
    })
  })
  return Array.from({ length: n }, (_, j) => {
    const parts: string[] = []
    for (const r of filled) {
      const v = (r[j] ?? '').replace(/\s+/g, ' ').trim()
      if (v && parts[parts.length - 1] !== v) parts.push(v)
    }
    return { label: parts.join(' '), parts }
  })
}

interface Ctx {
  docYear: number | null
  docUniversity: string | null
  fileName: string
  where: string
  docText: string // 자료 첫 쪽 글(뒤 쪽에 안내 글이 없을 때 쓴다)
}

interface CutCol {
  idx: number
  kind: 50 | 70
  label: string
  year: number | null
  track: string
  rank: number
  kindCol?: number // 컷 종류가 줄마다 다른 칸에 적힌 표('기준Cut' 칸 값이 '70% Cut')
}

function readTable(t0: Table, before: string[], ctx: Ctx, notes: string[]): { rows: CutoffDraft[]; reason: string | null } {
  // 여러 열에 걸친 같은 글 한 가지뿐인 머리 줄은 표 제목이다("2024~2026학년도 수시모집 학생부교과전형 입시결과")
  const isTitleRow = (r: string[]): boolean => {
    const v = r.filter(Boolean)
    return v.length >= 3 && new Set(v).size === 1
  }
  const t: Table = { ...t0, head: t0.head.filter((r) => !isTitleRow(r)), title: [...t0.title, ...t0.head.filter(isTitleRow).map((r) => r.find(Boolean) ?? '')] }
  const cols = columnLabels(t.head, t.placed)
  const label = cols.map((c) => c.label).filter(Boolean).join(', ').slice(0, 70) || '찾지 못함'
  const find = (re: RegExp, not: number[] = []): number => cols.findIndex((c, i) => !not.includes(i) && re.test(c.label))
  const colValues = (j: number): string[] => t.data.map((r) => (r[j] ?? '').trim()).filter(Boolean)
  const textRatio = (j: number): number => {
    const v = colValues(j)
    return v.length ? v.filter((x) => !isNumCell(x) && !isDash(x) && !/^[\d.\s:-]+$/.test(x)).length / v.length : 0
  }
  let uniCol = cols.findIndex((c) => /^(대학|대학교|대학명)$/.test(c.label) || /^대학(교)?\s*명$/.test(c.label))
  // '대학' 열이 단과대학(공학, 인문대학)이면 대학 열로 쓰지 않는다
  if (uniCol >= 0 && ctx.docUniversity) {
    const v = colValues(uniCol)
    if (v.filter((x) => /대학교|대$|교대|과학기술원/.test(x)).length < v.length * 0.5) uniCol = -1
  }
  // 모집단위가 가장 구체적이다. '대학(학부)'처럼 단과대학 열 이름에 든 '학부'에 먼저 걸리지 않게 차례로 찾는다
  let dept = -1
  for (const re of [/모집\s*단위/, /학과|전공/, /학부/, /계열/]) {
    dept = cols.findIndex((c, i) => i !== uniCol && re.test(c.label) && textRatio(i) >= 0.6)
    if (dept >= 0) break
  }
  if (dept < 0) {
    // 이름 없는 학과 열('구분' 등): 글자 값이 대부분이고 서로 다른 값이 많은 열
    dept = cols.findIndex((_, j) => {
      if (j === uniCol) return false
      const v = t.data.map((r) => (r[j] ?? '').trim()).filter((x) => x && !SKIP_DEPT.test(x.replace(/\s/g, '')))
      const text = v.filter((x) => !isNumCell(x) && !isDash(x) && !SKIP_DEPT.test(x))
      return v.length > 0 && text.length / v.length >= 0.8 && new Set(text).size / Math.max(1, text.length) >= 0.5
    })
  }
  const track = cols.findIndex((c, i) => i !== uniCol && i !== dept && /전형/.test(c.label) && textRatio(i) >= 0.6)
  const quota = find(/모집\s*인원|선발\s*인원|^인원$|^정원$/)
  const yearCol = find(/^(학년도|연도|년도)$/)
  const roles = [uniCol, dept, track, quota, yearCol]
  const ctxText = [...t.title, ...before.slice(-12), ctx.fileName].join('\n')
  const noteText = cutsMentioned(ctxText).size ? ctxText : ctxText + '\n' + ctx.docText

  // 머리 칸 글이 옆 열에도 그대로 있으면 병합(여러 열에 걸친) 칸이다
  const spans = (j: number, p: string): boolean => t.head.some((r) => (r[j] ?? '').includes(p) && ((r[j - 1] ?? '') === r[j] || (r[j + 1] ?? '') === r[j]))
  // 전형 이름만 늘어선 머리 줄("논술(일반전형) … 학생부교과(일반전형) … 학생부종합(…)")은 다음 이름이 나올 때까지 오른쪽 열에 이어 붙인다
  const groupTrack: string[] = cols.map(() => '')
  for (const r of t.head.slice(0, -1)) {
    const v = r.filter(Boolean)
    if (!v.length || !v.every((x) => TRACKISH.test(x) && !NOT_TRACK.test(x))) continue
    let carry = ''
    cols.forEach((_, j) => {
      if (r[j]) carry = r[j]
      if (carry && !groupTrack[j]) groupTrack[j] = carry
    })
  }
  let cuts: CutCol[] = []
  cols.forEach((c, idx) => {
    if (roles.includes(idx)) return
    const kind = cutKind(c.parts[c.parts.length - 1] ?? '') ?? cutKind(c.label)
    if (!kind) return
    const upper = c.parts.slice(0, -1).filter((p) => TRACKISH.test(p) && !NOT_TRACK.test(p) && spans(idx, p))
    const y = c.label.match(YEAR_IN)
    const rank = (/등급|교과/.test(c.label) ? 2 : 0) + (/최종|등록/.test(c.label) ? 1 : 0) - (/점수/.test(c.label) && !/등급/.test(c.label) ? 1 : 0)
    cuts.push({ idx, kind, label: c.label, year: y ? Number(y[1]) : null, track: groupTrack[idx] || upper.join(' '), rank })
  })
  if (!cuts.length) {
    // 컷 종류가 칸 값으로 적힌 표: '기준Cut' 열 값이 '70% Cut', 옆 '등급' 열이 값
    const kindCol = cols.findIndex((_, j) => {
      if (roles.includes(j)) return false
      const v = t.data.map((r) => (r[j] ?? '').trim()).filter(Boolean)
      return v.length > 0 && v.filter((x) => cutKind(x)).length / v.length >= 0.6
    })
    if (kindCol >= 0) {
      const grade = cols.map((c, idx) => ({ c, idx })).filter(({ c, idx }) => idx !== kindCol && !roles.includes(idx) && /등급|성적|내신|점수|값/.test(c.label) && !NOT_CUT.test(c.label))
      const g = grade.find((x) => x.idx > kindCol) ?? grade[0]
      if (g) for (const kind of [50, 70] as const) cuts.push({ idx: g.idx, kind, label: `${cols[kindCol].label}·${g.c.label}`, year: null, track: '', rank: 1, kindCol })
    }
  }
  if (!cuts.length) {
    // 안내 글 반영: '등급' 열이 있고, 안내 글·파일 이름에 한 가지 컷만 적혀 있을 때
    const said = cutsMentioned(noteText)
    const grade = cols.map((c, idx) => ({ c, idx })).filter(({ c, idx }) => !roles.includes(idx) && /등급|교과\s*성적|내신/.test(c.label) && !NOT_CUT.test(c.label) && !/점수/.test(c.label))
    if (said.size === 1 && grade.length) {
      const kind = [...said][0]
      cuts = grade.map(({ c, idx }) => ({ idx, kind, label: `${c.label} (안내 글: ${kind}% 컷)`, year: c.label.match(YEAR_IN) ? Number(c.label.match(YEAR_IN)![1]) : null, track: c.parts.slice(0, -1).filter((p) => TRACKISH.test(p) && !NOT_TRACK.test(p)).join(' '), rank: 1 }))
      notes.push(`${ctx.where}컷 열 이름은 없지만 안내 글의 '${kind}% 컷'에 따라 '${grade.map((g) => g.c.label).join(', ')}' 열을 ${kind}% 컷으로 읽었습니다.`)
    }
  }
  if (!cuts.length) {
    notes.push(`${ctx.where}50%·70% 컷 열이 없는 표는 건너뛰었습니다(머리 줄: ${label})`)
    return { rows: [], reason: `50%·70% 열을 찾지 못했습니다(머리 줄: ${label})` }
  }
  if (dept < 0) {
    notes.push(`${ctx.where}학과(모집단위) 열이 없는 표는 건너뛰었습니다(머리 줄: ${label})`)
    return { rows: [], reason: `학과 열을 찾지 못했습니다(머리 줄: ${label})` }
  }
  const fallbackUni = ctx.docUniversity || uniInText(ctxText) || ''
  if (uniCol < 0 && !fallbackUni) {
    notes.push(`${ctx.where}대학 열이 없고 자료의 대학도 알 수 없어 건너뛰었습니다. 자료 관리 표에서 이 자료의 대학을 넣어 주세요.`)
    return { rows: [], reason: '대학을 알 수 없습니다(자료 관리 표에서 대학을 넣어 주세요)' }
  }
  if (uniCol < 0) notes.push(`${ctx.where}대학 열이 없어 '${fallbackUni}'(으)로 읽었습니다.`)
  const headTitles = t.head.map((r) => r.filter(Boolean)).filter((r) => r.length === 1).map((r) => r[0])
  const lines = [...before, ...t.title, ...headTitles].reverse().map((l) => l.trim())
  const heading =
    track < 0
      ? (lines.map((l) => l.match(HEADING)?.[1]).find(Boolean) ??
        // 표 제목 속 전형 이름: "2024~2026학년도 수시모집 학생부교과전형 입시결과" → 학생부교과전형
        lines.map((l) => l.match(/((?:학생부\s*(?:교과|종합)|논술|실기|특기자)(?:전형)?(?:\s*\([^)]{1,20}\))?)/)?.[1]).find(Boolean) ??
        '')
      : ''

  // 연도·전형(위 칸)별로 50%·70% 후보 열을 모은다(앞 순위부터)
  const groups = new Map<string, { year: number | null; track: string; c50: CutCol[]; c70: CutCol[] }>()
  for (const c of cuts) {
    const k = `${c.year}|${c.track}`
    const g = groups.get(k) ?? { year: c.year, track: c.track, c50: [], c70: [] }
    ;(c.kind === 50 ? g.c50 : g.c70).push(c)
    groups.set(k, g)
  }
  for (const g of groups.values()) for (const a of [g.c50, g.c70]) a.sort((x, y) => y.rank - x.rank || x.idx - y.idx)

  const out: CutoffDraft[] = []
  let noYear = false
  let lastUni = ''
  let lastDept = ''
  let lastTrack = ''
  for (const r of t.data) {
    const u = uniCol >= 0 ? (r[uniCol] ?? '').trim() : ''
    const uni = u || (uniCol >= 0 ? lastUni : fallbackUni)
    if (u) lastUni = u
    const dc = (r[dept] ?? '').trim()
    if (SKIP_DEPT.test(dc.replace(/\s/g, ''))) continue
    const d = dc || lastDept
    if (dc) lastDept = dc
    const tc = track >= 0 ? (r[track] ?? '').trim() : ''
    if (tc) lastTrack = tc
    if (!uni || !d || isNumCell(d)) continue
    const rowYear = yearCol >= 0 ? num(r[yearCol], 2000, 2100) : null
    for (const g of groups.values()) {
      const pick = (a: CutCol[]): { v: number; c: CutCol } | null => {
        for (const c of a) {
          if (c.kindCol != null && cutKind(r[c.kindCol] ?? '') !== c.kind) continue
          const v = num(r[c.idx], 1, 9)
          if (v != null) return { v, c }
        }
        return null
      }
      const p50 = pick(g.c50)
      const p70 = pick(g.c70)
      if (!p50 && !p70) continue
      const year = g.year ?? rowYear ?? ctx.docYear
      if (year == null) {
        notes.push(`${ctx.where}연도를 알 수 없는 줄은 건너뛰었습니다. 자료 관리 표에서 이 자료의 연도를 넣어 주세요.`)
        noYear = true
        continue
      }
      out.push({
        year,
        university: uni,
        department: d,
        // 앞 번호·기호는 뗀다("2-1. 학생부종합(일반)" → "학생부종합(일반)")
        track: ((track >= 0 ? tc || lastTrack : '') || g.track || heading).replace(/^[▷▶■□◆◇◎○•❚\s]*(\d+(-\d+)?\.\s*)?/, '').trim(),
        quota: quota >= 0 ? num(r[quota], 0, 5000) : null,
        cut50: p50?.v ?? null,
        cut70: p70?.v ?? null,
        sourcePage: null,
        sourceLabel: [p50 && `50%: ${p50.c.label}`, p70 && `70%: ${p70.c.label}`].filter(Boolean).join(' / ') || null
      })
    }
  }
  return { rows: out, reason: out.length ? null : noYear ? '연도를 알 수 없습니다(자료 관리 표에서 연도를 넣어 주세요)' : '표에서 1~9 사이 컷 값을 찾지 못했습니다' }
}

/** 칸 격자로 읽은 쪽들에서 입결 줄을 뽑는다 */
export function extractFromLayout(
  pages: LayoutPage[],
  docYear: number | null,
  docUniversity: string | null = null,
  fileName = ''
): { rows: CutoffDraft[]; notes: string[]; skippedPages: { page: string | null; reason: string }[] } {
  const rows: CutoffDraft[] = []
  const notes: string[] = []
  const skippedPages: { page: string | null; reason: string }[] = []
  const docText = pages.length ? blocksToText(pages[0].blocks.filter((b) => b.kind === 'text')).slice(0, 2000) : ''
  for (const p of pages) {
    const where = p.page ? p.page + ': ' : ''
    const ctx: Ctx = { docYear, docUniversity, fileName, where, docText }
    const pageText = blocksToText(p.blocks)
    const ctxPage = { ...ctx, docUniversity: docUniversity || uniInText(pageText) }
    let n = 0
    let reason: string | null = null
    let grids = 0
    const before: string[] = []
    for (const b of p.blocks) {
      if (b.kind === 'text') {
        before.push(...b.text.split('\n').filter((l) => l.trim()))
        continue
      }
      grids++
      for (const t of splitTables(b.rows, b.headRows)) {
        const r = readTable(t, before, ctxPage, notes)
        for (const x of r.rows) rows.push({ ...x, sourcePage: p.page })
        n += r.rows.length
        if (!r.rows.length && r.reason) reason ??= r.reason
      }
    }
    if (!n && looksLikeCutoffs(pageText)) skippedPages.push({ page: p.page, reason: reason ?? (grids ? '표 머리 줄을 찾지 못했습니다' : '표 칸을 나눌 수 없는 형식입니다(PDF·한글·워드 표)') })
  }
  return { rows, notes: [...new Set(notes)], skippedPages }
}

/** 글로 읽은 쪽(md·csv 등)에서 뽑는다 — 시험과 예전 호출용 */
export function extractCutoffs(pages: Page[], docYear: number | null, docUniversity: string | null = null) {
  return extractFromLayout(
    pages.map((p) => ({ page: p.page, blocks: textToBlocks(p.text) })),
    docYear,
    docUniversity
  )
}

/** 마지막으로 뽑을 때 건너뛴 쪽(앱을 켜 둔 동안만 기억). AI 정리 화면이 쓴다. */
let lastSkipped: SkippedPart[] = []
export const getSkipped = (): SkippedPart[] => lastSkipped
export function forgetSkipped(docId: number, page: string | null): void {
  lastSkipped = lastSkipped.filter((s) => !(s.docId === docId && s.page === page))
}

type Key = { year: number; university: string; department: string; track: string }
const key = (r: Key): string => `${r.year}|${r.university}|${r.department}|${r.track}`

/** 입결 자료 전체에서 다시 뽑는다. 확인된 줄과 AI 가 정리한 줄은 그대로 두고, 그 자료의 규칙 미확인 줄만 바꾼다. */
export async function refreshCutoffs(db: DatabaseSync, root: string): Promise<{ added: number; kept: number; notes: string[]; skipped: SkippedPart[] }> {
  const docs = db.prepare("SELECT id, rel_path, year, university FROM docs WHERE kind = '입결' AND included = 1 AND error IS NULL").all() as {
    id: number
    rel_path: string
    year: number | null
    university: string | null
  }[]
  let added = 0
  let kept = 0
  const notes: string[] = []
  const skipped: SkippedPart[] = []
  for (const d of docs) {
    let pages: LayoutPage[]
    const name = d.rel_path.split('/').pop() ?? d.rel_path
    try {
      pages = await readLayout(join(root, d.rel_path))
    } catch (e) {
      notes.push(`${d.rel_path}: 읽지 못했습니다(${e instanceof Error ? e.message : String(e)})`)
      continue
    }
    // 글자가 거의 없는 PDF 는 그림(스캔)이다 — 앱도 AI 정리도 읽을 수 없다
    const chars = pages.reduce((s, p) => s + blocksToText(p.blocks).replace(/\s/g, '').length, 0)
    if (/\.pdf$/i.test(d.rel_path) && chars < 60 * Math.max(1, pages.length)) {
      notes.push(`${name} — 글자가 없는 그림(스캔) PDF라 읽지 못합니다. 엑셀·한글 원본을 구하거나 확인 화면에서 직접 넣어 주세요.`)
      continue
    }
    const uni = d.university ?? inferMeta(d.rel_path).university
    const { rows, notes: n, skippedPages } = extractFromLayout(pages, d.year, uni, name)
    notes.push(...n.map((x) => `${name} — ${x}`))
    const aiPages = new Set((db.prepare("SELECT DISTINCT source_page FROM cutoffs WHERE doc_id = ? AND method = 'ai'").all(d.id) as { source_page: string | null }[]).map((r) => String(r.source_page)))
    for (const s of skippedPages) if (!aiPages.has(String(s.page))) skipped.push({ docId: d.id, file: d.rel_path, ...s })
    const keep = db.prepare("SELECT year, university, department, track, verified FROM cutoffs WHERE doc_id = ? AND (verified = 1 OR method = 'ai')").all(d.id) as (Key & { verified: number })[]
    const vk = new Set(keep.map(key))
    kept += keep.filter((r) => r.verified).length
    db.exec('BEGIN')
    try {
      db.prepare("DELETE FROM cutoffs WHERE doc_id = ? AND verified = 0 AND method = 'rule'").run(d.id)
      const ins = db.prepare("INSERT INTO cutoffs(year, university, department, track, quota, cut50, cut70, doc_id, source_page, verified, method, source_label) VALUES (?,?,?,?,?,?,?,?,?,0,'rule',?)")
      const seen = new Set<string>()
      for (const r of rows) {
        const k = key(r)
        if (vk.has(k) || seen.has(k)) continue
        seen.add(k)
        ins.run(r.year, r.university, r.department, r.track, r.quota, r.cut50, r.cut70, d.id, r.sourcePage, r.sourceLabel ?? null)
        added++
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  if (!docs.length) notes.push("'입결'로 분류된 자료가 없습니다. 자료 폴더 표에서 유형을 확인하세요.")
  lastSkipped = skipped
  return { added, kept, notes, skipped }
}

export function updateCutoff(
  db: DatabaseSync,
  id: number,
  patch: Partial<{ year: number; university: string; department: string; track: string; quota: number | null; cut50: number | null; cut70: number | null; verified: boolean }>
): void {
  const cols: Record<string, string> = { year: 'year', university: 'university', department: 'department', track: 'track', quota: 'quota', cut50: 'cut50', cut70: 'cut70', verified: 'verified' }
  const sets: string[] = []
  const vals: (string | number | null)[] = []
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in cols)) continue
    if ((k === 'cut50' || k === 'cut70') && v != null && !(Number(v) >= 1 && Number(v) <= 9)) throw new Error('컷은 1~9 등급 사이 값입니다.')
    sets.push(`${cols[k]} = ?`)
    vals.push(k === 'verified' ? (v ? 1 : 0) : (v as string | number | null))
  }
  if (sets.length) db.prepare(`UPDATE cutoffs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id)
}
