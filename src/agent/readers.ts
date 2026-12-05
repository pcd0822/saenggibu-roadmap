// 자료 폴더 파일 읽기. 파일은 읽기만 하고 절대 쓰지 않는다(열기 모드 'r').
// 형식마다 "쪽(page) 단위 글"로 돌려준다. 쪽 개념이 없으면 page=null, 엑셀은 시트 이름.
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

export interface Page {
  page: string | null
  text: string
}

export const SUPPORTED = ['.md', '.txt', '.csv', '.xlsx', '.docx', '.pdf', '.hwpx'] as const

export function isSupported(path: string): boolean {
  return (SUPPORTED as readonly string[]).includes(extname(path).toLowerCase())
}

export async function readDocument(path: string, buf?: Buffer): Promise<Page[]> {
  const data = buf ?? (await readFile(path))
  const ext = extname(path).toLowerCase()
  switch (ext) {
    case '.md':
    case '.txt':
      return [{ page: null, text: decodeText(data) }]
    case '.csv':
      return [{ page: null, text: decodeText(data).replace(/,/g, ' | ') }]
    case '.xlsx':
      return readXlsx(data)
    case '.docx':
      return readDocx(data)
    case '.pdf':
      return readPdf(data)
    case '.hwpx':
      return readHwpx(data)
    default:
      throw new Error('지원하지 않는 형식: ' + ext)
  }
}

/** UTF-8(BOM 포함)을 먼저, 깨지면 EUC-KR(CP949)로 읽는다 — 학교 CSV 는 CP949 가 많다. */
export function decodeText(data: Buffer): string {
  const utf8 = new TextDecoder('utf-8', { fatal: true })
  try {
    return utf8.decode(data).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('euc-kr').decode(data)
  }
}

async function readXlsx(data: Buffer): Promise<Page[]> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(data as unknown as ArrayBuffer)
  const pages: Page[] = []
  wb.eachSheet((ws) => {
    const lines: string[] = []
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map(cellText)
      if (vals.some((v) => v !== '')) lines.push(vals.join(' | '))
    })
    if (lines.length) pages.push({ page: ws.name, text: lines.join('\n') })
  })
  return pages
}

function cellText(v: unknown): string {
  if (v == null) return ''
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if ('result' in o) return cellText(o.result)
    if ('text' in o) return String(o.text)
    if ('richText' in o) return (o.richText as { text: string }[]).map((r) => r.text).join('')
    if (v instanceof Date) return v.toISOString().slice(0, 10)
  }
  return String(v).trim()
}

async function readDocx(data: Buffer): Promise<Page[]> {
  const mammoth = await import('mammoth')
  const r = await mammoth.extractRawText({ buffer: data })
  return [{ page: null, text: r.value }]
}

async function readPdf(data: Buffer): Promise<Page[]> {
  const { extractText, getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(data))
  const { text } = await extractText(pdf, { mergePages: false })
  return text.map((t, i) => ({ page: `${i + 1}쪽`, text: t }))
}

/** hwpx 는 zip 안의 Contents/section*.xml 에 본문이 있다. <hp:t> 글자만 모으고 문단마다 줄을 바꾼다. */
async function readHwpx(data: Buffer): Promise<Page[]> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(data)
  const names = Object.keys(zip.files)
    .filter((n) => /^Contents\/section\d+\.xml$/i.test(n))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
  const pages: Page[] = []
  for (const [i, n] of names.entries()) {
    const xml = await zip.files[n].async('string')
    const text = xml
      .replace(/<\/hp:p>/g, '\n')
      .replace(/<hp:tab\/>/g, '\t')
      .replace(/<(?!\/?hp:t\b)[^>]+>/g, '')
      .replace(/<\/?hp:t[^>]*>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    pages.push({ page: names.length > 1 ? `구역 ${i + 1}` : null, text: text.replace(/\n{3,}/g, '\n\n').trim() })
  }
  return pages
}

/** 쪽 글을 검색용 조각으로 나눈다. 문단 경계를 우선하고 너무 길면 자른다. */
export function chunkPages(pages: Page[], size = 700, overlap = 80): { page: string | null; body: string }[] {
  const out: { page: string | null; body: string }[] = []
  for (const p of pages) {
    const paras = p.text.split(/\n\s*\n|\n(?=[□○◦▶■●\-*#]|\d+\.)/).map((x) => x.trim()).filter(Boolean)
    let buf = ''
    const flush = (): void => {
      if (buf.trim()) out.push({ page: p.page, body: buf.trim() })
      buf = ''
    }
    for (const para of paras) {
      if (para.length > size) {
        flush()
        for (let i = 0; i < para.length; i += size - overlap) out.push({ page: p.page, body: para.slice(i, i + size) })
        continue
      }
      if (buf.length + para.length + 1 > size) flush()
      buf += (buf ? '\n' : '') + para
    }
    flush()
  }
  return out
}
