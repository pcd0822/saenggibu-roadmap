// 색인된 자료 조회·검색. 모든 검색은 '포함'으로 표시된 자료만 대상으로 한다.
import type { DatabaseSync } from 'node:sqlite'
import type { DocKind, DocRow, SearchHit } from '@shared/types'
import { DOC_KINDS } from '@shared/types'
import type { CutoffRow } from '@core/position'

export function listDocs(db: DatabaseSync): DocRow[] {
  const rows = db
    .prepare(
      `SELECT d.*, (SELECT COUNT(*) FROM chunks c WHERE c.doc_id = d.id) AS n
         FROM docs d ORDER BY d.rel_path`
    )
    .all() as unknown as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as number,
    relPath: r.rel_path as string,
    kind: (r.kind as DocKind) ?? '기타',
    year: (r.year as number | null) ?? null,
    university: (r.university as string | null) ?? null,
    docType: (r.doc_type as string) ?? '',
    included: !!r.included,
    chunks: r.n as number,
    pages: (r.pages as number | null) ?? 0,
    indexedAt: (r.indexed_at as string | null) ?? null,
    error: (r.error as string | null) ?? null
  }))
}

export function updateDoc(
  db: DatabaseSync,
  id: number,
  patch: Partial<Pick<DocRow, 'kind' | 'year' | 'university' | 'included'>>
): void {
  if (patch.kind && !(DOC_KINDS as readonly string[]).includes(patch.kind)) throw new Error('알 수 없는 유형')
  const sets: string[] = []
  const vals: (string | number | null)[] = []
  if (patch.kind !== undefined) (sets.push('kind = ?'), vals.push(patch.kind))
  if (patch.year !== undefined) (sets.push('year = ?'), vals.push(patch.year))
  if (patch.university !== undefined) (sets.push('university = ?'), vals.push(patch.university || null))
  if (patch.included !== undefined) (sets.push('included = ?'), vals.push(patch.included ? 1 : 0))
  if (!sets.length) return
  db.prepare(`UPDATE docs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id)
}

export interface SearchOpts {
  kind?: DocKind
  year?: number
  university?: string
  limit?: number
}

/**
 * 검색. 세 글자 이상 낱말은 FTS5 trigram(세 글자 단위 색인)으로, 두 글자 낱말은 LIKE 로 찾는다.
 * 여러 낱말은 모두 들어 있어야 한다(AND).
 */
export function searchDocs(db: DatabaseSync, query: string, opts: SearchOpts = {}): SearchHit[] {
  const words = query.split(/\s+/).map((w) => w.replace(/["*()^:]/g, '')).filter((w) => w.length >= 2).slice(0, 8)
  if (!words.length) return []
  const long = words.filter((w) => [...w].length >= 3)
  const short = words.filter((w) => [...w].length < 3)
  const where: string[] = ['d.included = 1']
  const vals: (string | number)[] = []
  let from = 'chunks c JOIN docs d ON d.id = c.doc_id'
  let order = 'c.doc_id, c.ord'
  if (long.length) {
    from = 'chunks_fts f JOIN chunks c ON c.id = f.rowid JOIN docs d ON d.id = c.doc_id'
    where.push('chunks_fts MATCH ?')
    vals.push(long.map((w) => `"${w}"`).join(' AND '))
    order = 'bm25(chunks_fts)'
  }
  for (const w of short) {
    where.push('c.body LIKE ?')
    vals.push(`%${w}%`)
  }
  if (opts.kind) (where.push('d.kind = ?'), vals.push(opts.kind))
  if (opts.year) (where.push('d.year = ?'), vals.push(opts.year))
  if (opts.university) (where.push('(d.university LIKE ? OR d.rel_path LIKE ?)'), vals.push(`%${opts.university}%`, `%${opts.university}%`))
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 30)
  const rows = db
    .prepare(
      `SELECT c.id AS chunk_id, c.doc_id, c.page, c.body, d.rel_path, d.kind, d.year
         FROM ${from} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${limit}`
    )
    .all(...vals) as unknown as Array<{ chunk_id: number; doc_id: number; page: string | null; body: string; rel_path: string; kind: DocKind; year: number | null }>
  return rows.map((r) => ({
    chunkId: r.chunk_id,
    docId: r.doc_id,
    relPath: r.rel_path,
    page: r.page,
    snippet: snippet(r.body, words),
    kind: r.kind,
    year: r.year
  }))
}

/** 보기용 글: 마크다운 표 구분 줄, 머리 기호(#, >)를 걷어 낸다. 색인은 원문 그대로 둔다. */
export function readable(body: string): string {
  return body
    .split('\n')
    .filter((l) => !/^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*(:?-{3,}:?)?\s*$/.test(l))
    .map((l) =>
      l
        .replace(/^\s*(#{1,6}|>)\s?/, '')
        .replace(/^\s*\|\s?|\s?\|\s*$/g, '')
        .replace(/\s\|\s/g, '   ')
    )
    .join('\n')
}

export function snippet(body: string, words: string[], width = 160): string {
  const flat = readable(body).replace(/\s+/g, ' ')
  let at = -1
  for (const w of words) {
    at = flat.indexOf(w)
    if (at >= 0) break
  }
  if (at < 0) return flat.slice(0, width)
  const start = Math.max(0, at - width / 3)
  return (start > 0 ? '…' : '') + flat.slice(start, start + width) + (start + width < flat.length ? '…' : '')
}

export function readChunk(db: DatabaseSync, chunkId: number): { chunkId: number; relPath: string; page: string | null; body: string; prev: number | null; next: number | null } | null {
  const r = db
    .prepare('SELECT c.id, c.doc_id, c.ord, c.page, c.body, d.rel_path, d.included FROM chunks c JOIN docs d ON d.id = c.doc_id WHERE c.id = ?')
    .get(chunkId) as { id: number; doc_id: number; ord: number; page: string | null; body: string; rel_path: string; included: number } | undefined
  if (!r || !r.included) return null
  const near = (ord: number): number | null =>
    ((db.prepare('SELECT id FROM chunks WHERE doc_id = ? AND ord = ?').get(r.doc_id, ord) as { id: number } | undefined)?.id ?? null)
  return { chunkId: r.id, relPath: r.rel_path, page: r.page, body: r.body, prev: near(r.ord - 1), next: near(r.ord + 1) }
}

export function readChunkForView(db: DatabaseSync, chunkId: number): ReturnType<typeof readChunk> {
  const c = readChunk(db, chunkId)
  return c ? { ...c, body: readable(c.body) } : null
}

/** 자료 점검: 권장 유형 가운데 하나도 없는 것, 읽기 실패, 연도 모름 */
export function checkLibrary(docs: DocRow[], currentYear: number): string[] {
  const warn: string[] = []
  const inc = docs.filter((d) => d.included && !d.error)
  for (const k of DOC_KINDS) {
    if (k === '기타') continue
    if (!inc.some((d) => d.kind === k)) warn.push(`'${k}' 자료가 없습니다. 이 유형이 필요한 답은 "확인 필요"로 나옵니다.`)
  }
  const failed = docs.filter((d) => d.error).length
  if (failed) warn.push(`읽지 못한 파일이 ${failed}개 있습니다. 표에서 '읽기 실패'를 확인하세요.`)
  const cut = inc.filter((d) => d.kind === '입결')
  if (cut.length && !cut.some((d) => d.year != null && d.year >= currentYear - 1))
    warn.push(`최근 입결 자료(${currentYear - 1}년 이후)가 없습니다.`)
  const noYear = inc.filter((d) => d.year == null && d.kind !== '기타').length
  if (noYear) warn.push(`연도를 알 수 없는 자료가 ${noYear}개 있습니다. 표에서 연도를 넣으면 검색이 정확해집니다.`)
  return warn
}

// ---------- 입결(cutoffs) ----------

export function queryCutoffs(
  db: DatabaseSync,
  f: { university?: string; department?: string; year?: number; track?: string; verifiedOnly?: boolean; limit?: number }
): CutoffRow[] {
  const where: string[] = []
  const vals: (string | number)[] = []
  if (f.university) (where.push('c.university LIKE ?'), vals.push(`%${f.university}%`))
  if (f.department) (where.push('c.department LIKE ?'), vals.push(`%${f.department}%`))
  if (f.track) (where.push('c.track LIKE ?'), vals.push(`%${f.track}%`))
  if (f.year) (where.push('c.year = ?'), vals.push(f.year))
  if (f.verifiedOnly) where.push('c.verified = 1')
  const limit = Math.min(Math.max(f.limit ?? 30, 1), 200)
  const rows = db
    .prepare(
      `SELECT c.*, d.rel_path FROM cutoffs c LEFT JOIN docs d ON d.id = c.doc_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.year DESC, c.university, c.department LIMIT ${limit}`
    )
    .all(...vals) as unknown as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as number,
    year: r.year as number,
    university: r.university as string,
    department: r.department as string,
    track: r.track as string,
    quota: (r.quota as number | null) ?? null,
    cut50: (r.cut50 as number | null) ?? null,
    cut70: (r.cut70 as number | null) ?? null,
    verified: !!r.verified,
    method: r.method === 'ai' ? 'ai' : 'rule',
    sourceLabel: (r.source_label as string | null) ?? null,
    source: r.rel_path ? `${r.rel_path}${r.source_page ? ' ' + String(r.source_page) : ''}` : null
  }))
}
