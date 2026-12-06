// 입결 표 뽑기(코드). 자료 폴더의 '입결' 자료를 읽기만 해서 표 줄을 cutoffs 로 옮긴다.
// 머리 줄이 50%·70% 를 뜻하는 열만 컷으로 읽는다(중위·50%cut·두 줄 머리글·연도별 열 포함).
// '평균'·'최저'·'최고' 같은 다른 열을 컷으로 바꿔 넣지 않는다.
// 규칙으로 못 읽은 쪽은 '건너뛴 자료'로 모아 두고, 교사가 원하면 AI 로 정리한다(cutoffsAi.ts).
// 뽑은 줄은 모두 미확인(verified=0)이며, 교사가 확인 화면에서 원문과 대조한 뒤에만 비교에 쓰인다.
import type { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { splitRow } from '@core/csv'
import { readDocument, type Page } from './readers'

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

const H = {
  university: /^(대학|대학교|대학명)$/,
  department: /학과|학부|모집\s*단위|전공|계열/,
  track: /전형/,
  quota: /모집\s*인원|선발\s*인원|^인원$|^정원$/,
  year: /^(학년도|연도|년도)$/
}

/** 컷이 아닌 통계 열. 이 낱말이 든 열은 50%·70% 로 읽지 않는다. */
const NOT_CUT = /평균|최저|최고|최소|최대|표준\s*편차|경쟁|충원|인원/
const CUT_HINT = /%|퍼센트|백분위|컷|cut|등급|누적/i

/** 머리 칸 글자가 50%·70% 중 무엇을 뜻하는지. 아니면 null */
export function cutKind(label: string): 50 | 70 | null {
  const h = label.replace(/\s+/g, ' ').trim()
  if (!h || NOT_CUT.test(h)) return null
  if (/중위|중앙값|중간값|median/i.test(h)) return 50
  const has = (n: string): boolean => new RegExp(`(^|[^\\d.])${n}(?![\\d.])`).test(h) && CUT_HINT.test(h)
  if (has('50')) return 50
  if (has('70')) return 70
  return null
}

const YEAR_IN = /(?<!\d)(20\d{2})(?!\d)/

function cells(line: string): string[] {
  const l = line.trim()
  if (l.includes('|')) return l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
  // 탭 구분은 앞뒤 탭을 지우면 칸이 밀린다(엑셀의 빈 첫 칸·병합 칸). 줄 끝 공백만 지운다
  if (l.includes('\t')) return line.replace(/[\r ]+$/, '').split('\t').map((c) => c.trim())
  if (l.includes(',')) return splitRow(l)
  return []
}

const num = (s: string | undefined, lo: number, hi: number): number | null => {
  if (!s) return null
  const m = s.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)
  if (!m) return null
  const v = Number(m[0])
  return v >= lo && v <= hi ? v : null
}

const isNum = (x: string): boolean => /^-?\d+(\.\d+)?$/.test(x.replace(/,/g, ''))
const isYearCell = (x: string): boolean => /^20\d{2}(학년도|년)?$/.test(x)

interface CutCol {
  idx: number
  kind: 50 | 70
  year: number | null
  label: string
  rank: number // 높을수록 우선(최종·등록 열)
}

interface Head {
  raw: string[]
  university: number
  department: number
  track: number
  quota: number
  year: number
  cuts: CutCol[]
}

/** 여러 줄 머리글을 한 줄로 합친다. 위 칸이 비면 왼쪽 위 칸(병합)을 잇는다. */
function mergeHead(top: string[], sub: string[]): string[] {
  const n = Math.max(top.length, sub.length)
  const out: string[] = []
  let carry = ''
  for (let i = 0; i < n; i++) {
    const t = (top[i] ?? '').trim()
    const s = (sub[i] ?? '').trim()
    if (t) carry = t
    const upper = t || (s ? carry : '')
    out.push([upper, s].filter(Boolean).join(' '))
  }
  return out
}

function buildHead(raw: string[]): Head {
  const find = (re: RegExp, not: number[] = []): number => raw.findIndex((x, i) => !not.includes(i) && re.test(x.replace(/\s+/g, ' ').trim()))
  let university = find(H.university)
  if (university < 0) university = raw.findIndex((x) => /^대학/.test(x.trim()) && !/학과|학부|전형|고사/.test(x))
  let department = find(/학과|학부|모집\s*단위|전공/, [university])
  if (department < 0) department = find(/계열/, [university]) // '계열'은 모집단위 열이 없을 때만
  const track = find(H.track, [university, department])
  const quota = find(H.quota)
  const year = find(H.year)
  const cuts: CutCol[] = []
  raw.forEach((x, idx) => {
    const kind = cutKind(x)
    if (!kind || idx === university || idx === department || idx === track) return
    const y = x.match(YEAR_IN)
    cuts.push({ idx, kind, year: y ? Number(y[1]) : null, label: x.replace(/\s+/g, ' ').trim(), rank: /최종|등록/.test(x) ? 1 : 0 })
  })
  return { raw, university, department, track, quota, year, cuts }
}

/** 연도별로 50%·70% 열 하나씩 고른다(같은 연도에 둘 이상이면 최종·등록 열, 그다음 왼쪽 열). */
function cutGroups(h: Head): { year: number | null; c50: CutCol | null; c70: CutCol | null }[] {
  const by = new Map<string, { year: number | null; c50: CutCol | null; c70: CutCol | null }>()
  for (const c of h.cuts) {
    const k = String(c.year)
    const g = by.get(k) ?? { year: c.year, c50: null, c70: null }
    const slot = c.kind === 50 ? 'c50' : 'c70'
    const cur = g[slot]
    if (!cur || c.rank > cur.rank) g[slot] = c
    by.set(k, g)
  }
  return [...by.values()]
}

/** 머리 줄: 숫자 칸이 없고(연도는 허용), '학과·모집단위·전형'으로 시작하는 칸이 있다.
 *  '가학과'·'학생부종합' 같은 데이터 칸은 이 낱말로 시작하지 않아 머리로 잡히지 않는다. */
const HEAD_KEY = /^(모집\s*단위|학과|학부|전공|계열|전형)/
const looksHead = (c: string[]): boolean =>
  !c.some((x) => isNum(x) && !isYearCell(x)) && c.filter(Boolean).length >= 2 && c.some((x) => HEAD_KEY.test(x.trim()))

/** 머리 줄 바로 다음의 둘째·셋째 머리 줄(50%|70%, 2025|2024 처럼). 숫자는 연도와 50·70 만 허용.
 *  컷·연도 낱말이 없는 글자뿐인 줄은 아직 컷 열을 못 찾은 머리일 때만 머리로 본다(데이터 줄을 머리로 삼키지 않게). */
const looksSubHead = (c: string[], head: Head): boolean => {
  const filled = c.filter(Boolean)
  if (!filled.length || !filled.every((x) => !isNum(x) || isYearCell(x) || /^(50|70)$/.test(x))) return false
  if (filled.some((x) => cutKind(x) || isYearCell(x) || /^(50|70)\s*%?$/.test(x))) return true
  return !head.cuts.length && filled.every((x) => !/\d/.test(x))
}

/** 이 쪽 글이 입결 숫자를 담고 있어 보이는가(1~9 사이 소수가 셋 이상) */
export function looksLikeCutoffs(text: string): boolean {
  return (text.match(/(?<![\d.])[1-9]\.\d{1,2}(?![\d.])/g) ?? []).length >= 3
}

/** 쪽 머리(앞부분)에 대학 이름이 하나만 나오면 그 이름 */
function uniInText(text: string): string | null {
  const names = new Set([...text.slice(0, 600).matchAll(/([가-힣]{2,10}(?:대학교|교육대학교|과학기술원))/g)].map((m) => m[1]))
  return names.size === 1 ? [...names][0] : null
}

export function extractCutoffs(
  pages: Page[],
  docYear: number | null,
  docUniversity: string | null = null
): { rows: CutoffDraft[]; notes: string[]; skippedPages: { page: string | null; reason: string }[] } {
  const rows: CutoffDraft[] = []
  const notes: string[] = []
  const skippedPages: { page: string | null; reason: string }[] = []
  for (const p of pages) {
    const where = p.page ? p.page + ': ' : ''
    let head: Head | null = null
    let headRows = 0 // 머리 줄 수(데이터 줄이 나오기 전까지 늘어남)
    let sawData = false
    let lastUni = ''
    let lastDept = ''
    let pageRows = 0
    let tableLines = 0
    let reason: string | null = null
    const pageUni = uniInText(p.text)
    const fallbackUni = docUniversity || pageUni || ''

    for (const line of p.text.split('\n')) {
      const c = cells(line)
      if (c.length >= 3) tableLines++
      if (c.length < 3) {
        if (!c.length) head = null
        continue
      }
      if (c.every((x) => /^:?-{2,}:?$/.test(x) || x === '')) continue // 마크다운 구분 줄

      if (head && !sawData && headRows < 3 && looksSubHead(c, head)) {
        head = buildHead(mergeHead(head.raw, c))
        headRows++
        continue
      }
      if (looksHead(c)) {
        head = buildHead(c)
        headRows = 1
        sawData = false
        lastUni = ''
        lastDept = ''
        continue
      }
      if (!head) continue
      if (!sawData) {
        sawData = true
        const label = head.raw.join(', ').slice(0, 60)
        if (!head.cuts.length) {
          notes.push(`${where}50%·70% 컷 열이 없는 표는 건너뛰었습니다(머리 줄: ${label})`)
          reason = `50%·70% 열을 찾지 못했습니다(머리 줄: ${label})`
        } else if (head.department < 0) {
          notes.push(`${where}학과(모집단위) 열이 없는 표는 건너뛰었습니다(머리 줄: ${label})`)
          reason = `학과 열을 찾지 못했습니다(머리 줄: ${label})`
        } else if (head.university < 0 && !fallbackUni) {
          notes.push(`${where}대학 열이 없고 자료의 대학도 알 수 없어 건너뛰었습니다. 자료 관리 표에서 대학을 넣어 주세요.`)
          reason = '대학 열이 없고 자료의 대학을 알 수 없습니다'
        } else if (head.university < 0) {
          notes.push(`${where}대학 열이 없어 '${fallbackUni}'(으)로 읽었습니다.`)
        }
      }
      if (!head.cuts.length || head.department < 0) continue

      const uni = (head.university >= 0 ? (c[head.university] ?? '').trim() : '') || (head.university >= 0 ? lastUni : fallbackUni)
      if (uni) lastUni = uni
      const deptCell = (c[head.department] ?? '').trim()
      const dept = deptCell || lastDept
      if (deptCell) lastDept = deptCell
      if (!uni || !dept) continue
      const rowYear = head.year >= 0 ? num(c[head.year], 2000, 2100) : null

      for (const g of cutGroups(head)) {
        const cut50 = g.c50 ? num(c[g.c50.idx], 1, 9) : null
        const cut70 = g.c70 ? num(c[g.c70.idx], 1, 9) : null
        if (cut50 == null && cut70 == null) continue
        const year = g.year ?? rowYear ?? docYear
        if (year == null) {
          notes.push(`${where}연도를 알 수 없는 줄은 건너뛰었습니다. 자료 관리 표에서 연도를 넣어 주세요.`)
          continue
        }
        const labels = [g.c50 && `50%: ${g.c50.label}`, g.c70 && `70%: ${g.c70.label}`].filter(Boolean).join(' / ')
        rows.push({
          year,
          university: uni,
          department: dept,
          track: head.track >= 0 ? (c[head.track] ?? '').trim() : '',
          quota: head.quota >= 0 ? num(c[head.quota], 0, 5000) : null,
          cut50,
          cut70,
          sourcePage: p.page,
          sourceLabel: labels || null
        })
        pageRows++
      }
    }
    if (!pageRows && looksLikeCutoffs(p.text)) {
      skippedPages.push({
        page: p.page,
        reason: reason ?? (tableLines ? '표 머리 줄을 찾지 못했습니다' : '표 칸을 나눌 수 없는 형식입니다(PDF·한글·워드 표)')
      })
    }
  }
  return { rows, notes: [...new Set(notes)], skippedPages }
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
    let pages: Page[]
    try {
      pages = await readDocument(join(root, d.rel_path))
    } catch (e) {
      notes.push(`${d.rel_path}: 읽지 못했습니다(${e instanceof Error ? e.message : String(e)})`)
      continue
    }
    const { rows, notes: n, skippedPages } = extractCutoffs(pages, d.year, d.university)
    const name = d.rel_path.split('/').pop()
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
