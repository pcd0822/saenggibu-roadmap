// 자료 폴더 색인. 폴더는 읽기만 한다 — 파일을 만들거나 고치거나 옮기지 않는다.
// 내용 해시가 같으면 건너뛰고(증분), 사라진 파일은 색인에서만 지운다.
import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { IndexProgress } from '@shared/types'
import { chunkPages, isSupported, readDocument } from './readers'
import { inferMeta } from './meta'

const SKIP_DIRS = new Set(['.git', '.obsidian', 'node_modules', '.trash'])
const MAX_BYTES = 60 * 1024 * 1024

export async function listFiles(root: string): Promise<string[]> {
  const out: string[] = []
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const e of entries) {
      if (e.name.startsWith('~$')) continue // 오피스 임시 파일
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await walk(p)
      } else if (e.isFile() && isSupported(p)) out.push(p)
    }
  }
  await walk(root)
  return out.sort()
}

export function emptyProgress(): IndexProgress {
  return { running: false, done: 0, total: 0, current: null, added: 0, updated: 0, removed: 0, failed: 0 }
}

export async function indexFolder(
  db: DatabaseSync,
  root: string,
  onProgress: (p: IndexProgress) => void = () => {}
): Promise<IndexProgress> {
  const files = await listFiles(root)
  const p: IndexProgress = { ...emptyProgress(), running: true, total: files.length }
  onProgress({ ...p })
  const seen = new Set<string>()
  const existing = new Map(
    (db.prepare('SELECT id, rel_path, hash FROM docs').all() as { id: number; rel_path: string; hash: string }[]).map((r) => [r.rel_path, r])
  )

  for (const abs of files) {
    const rel = relative(root, abs).split('\\').join('/')
    seen.add(rel)
    p.current = rel
    onProgress({ ...p })
    try {
      const st = await stat(abs)
      if (st.size > MAX_BYTES) throw new Error('파일이 너무 큽니다(60MB 초과)')
      const buf = await readFile(abs)
      const hash = createHash('sha1').update(buf).digest('hex')
      const prev = existing.get(rel)
      if (prev && prev.hash === hash && !isFailed(db, prev.id)) {
        p.done++
        continue
      }
      const pages = await readDocument(abs, buf)
      const chunks = chunkPages(pages)
      writeDoc(db, rel, hash, pages.length, chunks, prev?.id)
      if (prev) p.updated++
      else p.added++
    } catch (e) {
      p.failed++
      markFailed(db, rel, existing.get(rel)?.id, e instanceof Error ? e.message : String(e))
    }
    p.done++
    onProgress({ ...p })
  }

  for (const [rel, row] of existing) {
    if (!seen.has(rel)) {
      deleteDocChunks(db, row.id)
      const used = db.prepare('SELECT 1 FROM cutoffs WHERE doc_id = ? LIMIT 1').get(row.id)
      // 입결 표가 이 자료를 근거로 쓰고 있으면 기록은 남기고 '사라짐'으로 표시한다
      if (used) db.prepare("UPDATE docs SET error = '폴더에서 사라진 파일', hash = '' WHERE id = ?").run(row.id)
      else db.prepare('DELETE FROM docs WHERE id = ?').run(row.id)
      p.removed++
    }
  }
  p.running = false
  p.current = null
  onProgress({ ...p })
  return p
}

function isFailed(db: DatabaseSync, id: number): boolean {
  const r = db.prepare('SELECT error FROM docs WHERE id = ?').get(id) as { error: string | null } | undefined
  return !!r?.error
}

function deleteDocChunks(db: DatabaseSync, docId: number): void {
  const rows = db.prepare('SELECT id, body FROM chunks WHERE doc_id = ?').all(docId) as { id: number; body: string }[]
  const del = db.prepare("INSERT INTO chunks_fts(chunks_fts, rowid, body) VALUES('delete', ?, ?)")
  for (const r of rows) del.run(r.id, r.body)
  db.prepare('DELETE FROM chunks WHERE doc_id = ?').run(docId)
}

function writeDoc(
  db: DatabaseSync,
  rel: string,
  hash: string,
  pageCount: number,
  chunks: { page: string | null; body: string }[],
  prevId?: number
): void {
  db.exec('BEGIN')
  try {
    let id = prevId
    if (id != null) {
      deleteDocChunks(db, id)
      // 교사가 고친 유형·연도·대학·포함 여부는 유지한다
      db.prepare("UPDATE docs SET hash = ?, pages = ?, error = NULL, indexed_at = datetime('now') WHERE id = ?").run(hash, pageCount, id)
    } else {
      const m = inferMeta(rel)
      const r = db
        .prepare("INSERT INTO docs(rel_path, hash, kind, year, university, doc_type, pages, indexed_at) VALUES (?,?,?,?,?,?,?,datetime('now'))")
        .run(rel, hash, m.kind, m.year, m.university, m.docType, pageCount)
      id = Number(r.lastInsertRowid)
    }
    const ins = db.prepare('INSERT INTO chunks(doc_id, page, ord, body) VALUES (?,?,?,?)')
    const fts = db.prepare('INSERT INTO chunks_fts(rowid, body) VALUES (?, ?)')
    chunks.forEach((c, i) => {
      const r = ins.run(id!, c.page, i, c.body)
      fts.run(Number(r.lastInsertRowid), c.body)
    })
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

function markFailed(db: DatabaseSync, rel: string, prevId: number | undefined, msg: string): void {
  if (prevId != null) {
    deleteDocChunks(db, prevId)
    db.prepare("UPDATE docs SET error = ?, hash = '', indexed_at = datetime('now') WHERE id = ?").run(msg.slice(0, 200), prevId)
  } else {
    const m = inferMeta(rel)
    db.prepare("INSERT INTO docs(rel_path, hash, kind, year, university, doc_type, error, indexed_at) VALUES (?,?,?,?,?,?,?,datetime('now'))").run(
      rel, '', m.kind, m.year, m.university, m.docType, msg.slice(0, 200)
    )
  }
}
