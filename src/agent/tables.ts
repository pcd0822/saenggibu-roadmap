// 표를 '칸 격자'로 읽기(입결 뽑기용). 검색용 글 읽기(readers.ts)와 따로 둔다.
// - 엑셀: 병합 칸은 같은 값으로 펼치고(exceljs 가 병합 범위의 모든 칸에 원래 값을 돌려준다), 칸 안 줄바꿈은 공백으로.
// - PDF: 글자 조각의 위치(x, y)로 줄과 열을 다시 세운다. 여러 열에 걸친 병합 머리글은 아래 열 모두에 붙이고,
//        세로로 쌓인 머리글은 머리 줄 여러 개로, 두 줄로 넘어간 칸 글자는 한 칸으로 잇는다.
// - 그 밖(md·txt·csv·docx·hwpx): 글을 줄로 나눠 '|'·탭·쉼표로 칸을 나눈다.
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { splitRow } from '@core/csv'
import { readDocument } from './readers'

export type Block = { kind: 'text'; text: string } | { kind: 'grid'; rows: string[][]; headRows?: number }
export interface LayoutPage {
  page: string | null
  blocks: Block[]
}

/** 한 줄을 칸으로 나눈다. 칸 구분이 없으면 빈 배열 */
export function cells(line: string): string[] {
  const l = line.trim()
  if (l.includes('|')) return l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
  // 탭 구분은 앞뒤 탭을 지우면 칸이 밀린다(엑셀의 빈 첫 칸·병합 칸). 줄 끝 공백만 지운다
  if (l.includes('\t')) return line.replace(/[\r ]+$/, '').split('\t').map((c) => c.trim())
  if (l.includes(',')) return splitRow(l)
  return []
}

const isSep = (c: string[]): boolean => c.length > 0 && c.every((x) => /^:?-+:?$/.test(x) || x === '') && c.some(Boolean)

/** 글을 글 덩어리와 표 덩어리로 나눈다. 빈 줄이나 칸 없는 줄에서 표가 끝난다. */
export function textToBlocks(text: string): Block[] {
  const blocks: Block[] = []
  let grid: string[][] = []
  let buf: string[] = []
  const flushGrid = (): void => {
    if (grid.length) blocks.push({ kind: 'grid', rows: grid })
    grid = []
  }
  const flushText = (): void => {
    if (buf.join('').trim()) blocks.push({ kind: 'text', text: buf.join('\n') })
    buf = []
  }
  for (const line of text.split('\n')) {
    const c = cells(line)
    const isRow = line.trim().startsWith('|') ? c.length >= 2 : c.length >= 3
    if (isRow) {
      if (isSep(c)) continue
      flushText()
      grid.push(c)
    } else {
      flushGrid()
      buf.push(line)
    }
  }
  flushGrid()
  flushText()
  return blocks
}

/** 표 덩어리를 글로(AI 에 보내거나 낱말을 찾을 때). 머리 줄도 그대로 둔다 */
export function blocksToText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.kind === 'text' ? b.text : '\n' + b.rows.map((r) => '| ' + r.join(' | ') + ' |').join('\n') + '\n'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// ---------- 엑셀 ----------

async function readXlsxLayout(data: Buffer): Promise<LayoutPage[]> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(data as unknown as ArrayBuffer)
  const pages: LayoutPage[] = []
  wb.eachSheet((ws) => {
    const rows: string[][] = []
    const n = ws.columnCount
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r)
      const v: string[] = []
      for (let c = 1; c <= n; c++) v.push(cellText(row.getCell(c).value))
      while (v.length && v[v.length - 1] === '') v.pop()
      rows.push(v)
    }
    const w = Math.max(0, ...rows.map((r) => r.length))
    const grid = rows.map((r) => [...r, ...Array(w - r.length).fill('')])
    if (grid.some((r) => r.some(Boolean))) pages.push({ page: ws.name, blocks: [{ kind: 'grid', rows: grid }] })
  })
  return pages
}

function cellText(v: unknown): string {
  if (v == null) return ''
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if (v instanceof Date) return v.toISOString().slice(0, 10)
    if ('result' in o) return cellText(o.result)
    if ('richText' in o) return (o.richText as { text: string }[]).map((r) => r.text).join('').replace(/\s*\n\s*/g, ' ').trim()
    if ('text' in o) return String(o.text).replace(/\s*\n\s*/g, ' ').trim()
    if ('error' in o) return ''
  }
  return String(v).replace(/\s*\n\s*/g, ' ').trim()
}

// ---------- PDF ----------

export interface PdfItem {
  x: number
  y: number // 글자 바닥선(위로 갈수록 큼)
  w: number
  h: number
  s: string
}

interface Cell {
  x0: number
  x1: number
  y: number
  s: string
}
interface Row {
  y: number
  cells: Cell[]
}

const NUM = /^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?%?$/
const DASH = /^[-–—－·]$/
const isYear = (s: string): boolean => /^20\d{2}(학년도|년)?$/.test(s)
const hangulEnd = /[가-힣]$/
const hangulStart = /^[가-힣]/

/** 같은 줄(바닥선 차 2.5 이하)의 조각을 모으고, 붙어 있는 조각은 한 칸으로 잇는다 */
function toRows(items: PdfItem[]): Row[] {
  const sorted = items.filter((i) => i.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
  const groups: { y: number; items: PdfItem[] }[] = []
  for (const it of sorted) {
    const g = groups.find((r) => Math.abs(r.y - it.y) <= 2.5)
    if (g) g.items.push(it)
    else groups.push({ y: it.y, items: [it] })
  }
  return groups.map((g) => {
    const its = g.items.sort((a, b) => a.x - b.x)
    const out: Cell[] = []
    for (const it of its) {
      const last = out[out.length - 1]
      const gap = last ? it.x - last.x1 : Infinity
      // 숫자 옆 숫자는 좁게 붙어 있어도 다른 칸이다("680 8.61"을 한 칸으로 잇지 않는다)
      const numPair = last && /[\d.%)]$/.test(last.s) && /^[-\d.(]/.test(it.s.trim())
      if (last && gap <= (numPair ? 0.8 : Math.max(4, it.h * 0.45))) {
        last.s += (gap > it.h * 0.15 ? ' ' : '') + it.s.trim()
        last.x1 = Math.max(last.x1, it.x + it.w)
      } else out.push({ x0: it.x, x1: it.x + it.w, y: it.y, s: it.s.trim() })
    }
    return { y: g.y, cells: out }
  })
}

const HEADWORD = /모집|학과|학부|단위|인원|경쟁|전형|등급|cut|컷|%|평균|구분|계열|학년도|성적|점수/i
const numCount = (r: Row): number => r.cells.filter((c) => (NUM.test(c.s) && !c.s.endsWith('%') && !isYear(c.s)) || DASH.test(c.s)).length
const isDataRow = (r: Row): boolean => {
  const nums = r.cells.filter((c) => NUM.test(c.s) && !c.s.endsWith('%') && !isYear(c.s))
  return nums.length >= 2 || (nums.some((c) => c.s.includes('.')) && r.cells.some((c) => !NUM.test(c.s) && !DASH.test(c.s)))
}
const isNoteRow = (r: Row): boolean => /^[※●○■□▷▶◆◇◎*\-–·•<[]|^\(\s*(주|단위|참고)/.test(r.cells[0]?.s ?? '') || (r.cells.length === 1 && r.cells[0].s.length > 15)

export function pdfItemsToBlocks(items: PdfItem[]): Block[] {
  const rows = toRows(items)
  const blocks: Block[] = []
  let text: string[] = []
  let pending: Row[] = []
  let table: { head: Row[]; data: Row[]; extra: Row[] } | null = null

  const pushText = (rs: Row[]): void => {
    text.push(...rs.map((r) => r.cells.map((c) => c.s).join('  ')))
  }
  const flushText = (): void => {
    if (text.length) blocks.push({ kind: 'text', text: text.join('\n') })
    text = []
  }
  const gapOf = (t: { data: Row[] }): number => {
    const d = t.data.slice(1).map((r, i) => t.data[i].y - r.y).sort((a, b) => a - b)
    return d.length ? d[Math.floor(d.length / 2)] : 18
  }
  const flushTable = (): void => {
    if (!table) return
    const t = table
    const gap = gapOf(t)
    // 표 끝 뒤에 남은 줄 가운데 마지막 데이터 줄 바로 밑의 짧은 줄만 표 안(넘어간 글자)으로 본다
    const last = t.data[t.data.length - 1].y
    const tail = pending.filter((r) => last - r.y <= gap * 0.9 && !isNoteRow(r))
    t.extra.push(...tail)
    pending = pending.filter((r) => !tail.includes(r))
    blocks.push(buildGrid(t.head, t.data, t.extra, gap))
    table = null
  }

  for (const r of rows) {
    if (!isDataRow(r)) {
      pending.push(r)
      continue
    }
    const headerish = (x: Row): boolean => x.cells.length >= 2 && !isNoteRow(x) && x.cells.every((c) => c.s.length <= 30) && numCount(x) === 0
    if (table && !pending.some((x) => headerish(x) && HEADWORD.test(x.cells.map((c) => c.s).join(' '))) && table.data[table.data.length - 1].y - r.y <= gapOf(table) * 3) {
      table.extra.push(...pending)
      pending = []
      table.data.push(r)
      continue
    }
    flushTable()
    // 데이터 줄 바로 위에서부터 머리 줄을 거슬러 모은다(안내 글·제목에서 멈춤)
    const head: Row[] = []
    let i = pending.length - 1
    let prevY = r.y
    while (i >= 0 && head.length < 10) {
      const p = pending[i]
      const shortOne = p.cells.length === 1 && p.cells[0].s.length <= 15 && !isNoteRow(p)
      if (prevY - p.y > 40 || !(headerish(p) || shortOne)) break
      head.unshift(p)
      prevY = p.y
      i--
    }
    pushText(pending.slice(0, i + 1))
    flushText()
    pending = []
    table = { head, data: [r], extra: [] }
  }
  flushTable()
  pushText(pending)
  flushText()
  return blocks
}

/** 데이터 줄의 칸 범위로 열을 정하고, 머리 칸은 겹치는 열 모두에(병합), 넘어간 글자는 가까운 데이터 줄에 붙인다 */
function buildGrid(head: Row[], data: Row[], extra: Row[], gap: number): Block {
  const spans = data.flatMap((r) => r.cells.map((c) => [c.x0, c.x1] as [number, number])).sort((a, b) => a[0] - b[0])
  const cols: [number, number][] = []
  for (const s of spans) {
    const c = cols[cols.length - 1]
    if (c && s[0] < c[1] - 0.5) c[1] = Math.max(c[1], s[1])
    else cols.push([s[0], s[1]])
  }
  const overlap = (c: Cell, k: number): number => Math.min(c.x1, cols[k][1]) - Math.max(c.x0, cols[k][0])
  const nearest = (c: Cell): number => {
    let best = 0
    let bd = Infinity
    cols.forEach((k, i) => {
      const d = Math.abs((c.x0 + c.x1) / 2 - (k[0] + k[1]) / 2)
      if (d < bd) (bd = d), (best = i)
    })
    return best
  }
  const one = (c: Cell): number => {
    let best = -1
    let bo = 0
    cols.forEach((_, i) => {
      const o = overlap(c, i)
      if (o > bo) (bo = o), (best = i)
    })
    return best >= 0 ? best : nearest(c)
  }
  const many = (c: Cell): number[] => {
    const hit = cols.map((k, i) => ({ i, o: overlap(c, i), w: Math.min(k[1] - k[0], c.x1 - c.x0) })).filter((x) => x.o > 0 && x.o >= 0.3 * Math.max(1, x.w))
    return hit.length ? hit.map((x) => x.i) : [nearest(c)]
  }

  const headRows = head.map((r) => {
    const out = cols.map(() => '')
    for (const c of r.cells) for (const k of many(c)) out[k] = out[k] ? out[k] + ' ' + c.s : c.s
    return out
  })
  // 칸마다 (y, 글) 조각을 모아 위에서 아래 차례로 잇는다
  const pieces = data.map(() => cols.map(() => [] as { y: number; s: string }[]))
  data.forEach((r, i) => r.cells.forEach((c) => pieces[i][one(c)].push({ y: c.y, s: c.s })))
  for (const r of extra) {
    let bi = -1
    let bd = Infinity
    data.forEach((d, i) => {
      const dd = Math.abs(d.y - r.y)
      if (dd < bd) (bd = dd), (bi = i)
    })
    if (bi < 0 || bd > gap * 1.5) continue
    for (const c of r.cells) pieces[bi][one(c)].push({ y: c.y, s: c.s })
  }
  const dataRows = pieces.map((row) =>
    row.map((ps) =>
      ps
        .sort((a, b) => b.y - a.y)
        .map((p) => p.s)
        .reduce((acc, s) => (!acc ? s : hangulEnd.test(acc) && hangulStart.test(s) ? acc + s : acc + ' ' + s), '')
    )
  )
  return { kind: 'grid', rows: [...headRows, ...dataRows], headRows: headRows.length }
}

/** 숫자 여러 개가 한 조각("98.74 2.35 2.48")으로 온 경우 글자 수 비율로 위치를 나눠 따로 놓는다 */
export function splitNumbers(it: PdfItem): PdfItem[] {
  const s = it.s
  if (!/^\s*[-\d.,%]+(\s+[-\d.,%]+)+\s*$/.test(s)) return [it]
  const per = it.w / Math.max(1, s.length)
  return [...s.matchAll(/\S+/g)].map((m) => ({ ...it, x: it.x + (m.index ?? 0) * per, w: m[0].length * per, s: m[0] }))
}

async function readPdfLayout(data: Buffer): Promise<LayoutPage[]> {
  const { getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(data))
  const pages: LayoutPage[] = []
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p)
    const tc = await page.getTextContent()
    const items: PdfItem[] = []
    for (const raw of tc.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
      if (!raw.str || !raw.str.trim() || !raw.transform) continue
      const t = raw.transform
      const it: PdfItem = { x: t[4], y: t[5], w: raw.width ?? 0, h: Math.abs(t[3]) || raw.height || 10, s: raw.str }
      items.push(...splitNumbers(it))
    }
    pages.push({ page: `${p}쪽`, blocks: pdfItemsToBlocks(items) })
  }
  return pages
}

/** 입결 뽑기용으로 자료를 읽는다 */
export async function readLayout(path: string): Promise<LayoutPage[]> {
  const ext = extname(path).toLowerCase()
  if (ext === '.xlsx') return readXlsxLayout(await readFile(path))
  if (ext === '.pdf') return readPdfLayout(await readFile(path))
  return (await readDocument(path)).map((p) => ({ page: p.page, blocks: textToBlocks(p.text) }))
}
