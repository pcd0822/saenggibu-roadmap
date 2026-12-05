// 역량 판정 이력과 AI 연결 분석 저장. 판정은 지우지 않고 쌓는다(이력). 화면은 교사 > AI > 규칙 순으로 쓴다.
import type { DatabaseSync } from 'node:sqlite'
import type { Level } from '@core/competency'
import type { Link, LinkKind, Confidence } from '@core/storyline'
import { keywords } from '@core/storyline'

export interface AssessRow {
  id: number
  asOf: number
  item: string
  level: Level
  source: 'ai' | 'teacher'
  evidenceIds: number[]
  note: string | null
  createdAt: string
  reverted: boolean // 교사가 '자동값으로 되돌림'
}

const REVERT = '[되돌림]'

export function listAssessments(db: DatabaseSync, studentId: number): AssessRow[] {
  const rows = db
    .prepare('SELECT * FROM competency_assessments WHERE student_id = ? ORDER BY created_at, id')
    .all(studentId) as unknown as Array<{ id: number; as_of: number; item: string; level: Level; source: 'ai' | 'teacher'; evidence_ids: string | null; note: string | null; created_at: string }>
  return rows.map((r) => ({
    id: r.id,
    asOf: r.as_of,
    item: r.item,
    level: r.level,
    source: r.source,
    evidenceIds: r.evidence_ids ? (JSON.parse(r.evidence_ids) as number[]) : [],
    note: r.note && r.note.startsWith(REVERT) ? r.note.slice(REVERT.length).trim() || null : r.note,
    createdAt: r.created_at,
    reverted: !!r.note?.startsWith(REVERT)
  }))
}

export function addAssessment(
  db: DatabaseSync,
  a: { studentId: number; asOf: number; item: string; level: Level; source: 'ai' | 'teacher'; evidenceIds?: number[]; note?: string | null; revert?: boolean }
): void {
  const note = a.revert ? `${REVERT} ${a.note ?? ''}`.trim() : (a.note ?? null)
  // created_at 은 초 단위라 같은 초에 여러 번 고치면 순서가 흔들린다 → id 순서를 함께 쓴다(listAssessments)
  db.prepare('INSERT INTO competency_assessments(student_id, as_of, item, level, source, evidence_ids, note) VALUES (?,?,?,?,?,?,?)').run(
    a.studentId,
    a.asOf,
    a.item,
    a.level,
    a.source,
    JSON.stringify(a.evidenceIds ?? []),
    note
  )
}

/** 기준 시점별 최신 판정: 교사 판정(되돌림이 아니면)과 AI 판정 */
export function currentAssessments(rows: AssessRow[], asOf: number): { teacher: Map<string, AssessRow>; ai: Map<string, AssessRow> } {
  const teacher = new Map<string, AssessRow>()
  const ai = new Map<string, AssessRow>()
  for (const r of rows) {
    if (r.asOf !== asOf) continue
    if (r.source === 'teacher') {
      if (r.reverted) teacher.delete(r.item)
      else teacher.set(r.item, r)
    } else ai.set(r.item, r)
  }
  return { teacher, ai }
}

// ---------- AI 연결 분석(최근 한 번만 보관) ----------

export interface AiStoryMeta {
  at: string
  asOf: number
  provider: string
  model: string
  dropped: number // 검증에서 뺀 연결 수
}

export function saveAiLinks(db: DatabaseSync, studentId: number, links: Link[], meta: AiStoryMeta, texts: Map<number, { termIndex: number; text: string }>): void {
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM record_units WHERE student_id = ?').run(studentId) // 연결도 함께 지워짐(외래 키)
    const unitOf = new Map<number, number>()
    const ins = db.prepare('INSERT INTO record_units(record_id, student_id, term_index, keywords) VALUES (?,?,?,?)')
    const ids = new Set(links.flatMap((l) => [l.from, l.to]))
    for (const rid of ids) {
      const t = texts.get(rid)
      if (!t) continue
      unitOf.set(rid, Number(ins.run(rid, studentId, t.termIndex, JSON.stringify(keywords(t.text).slice(0, 12))).lastInsertRowid))
    }
    const il = db.prepare('INSERT INTO unit_links(student_id, from_unit, to_unit, kind, evidence, confidence) VALUES (?,?,?,?,?,?)')
    for (const l of links) {
      const f = unitOf.get(l.from)
      const t = unitOf.get(l.to)
      if (f && t) il.run(studentId, f, t, l.kind, l.evidence, l.confidence)
    }
    db.prepare('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(`ai_story:${studentId}`, JSON.stringify(meta))
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function loadAiLinks(db: DatabaseSync, studentId: number): { links: Link[]; meta: AiStoryMeta } | null {
  const m = db.prepare('SELECT value FROM meta WHERE key = ?').get(`ai_story:${studentId}`) as { value: string } | undefined
  if (!m) return null
  const rows = db
    .prepare(
      `SELECT a.record_id AS f, b.record_id AS t, l.kind, l.evidence, l.confidence
         FROM unit_links l JOIN record_units a ON a.id = l.from_unit JOIN record_units b ON b.id = l.to_unit
        WHERE l.student_id = ?`
    )
    .all(studentId) as unknown as Array<{ f: number; t: number; kind: LinkKind; evidence: string; confidence: Confidence }>
  return { links: rows.map((r) => ({ from: r.f, to: r.t, kind: r.kind, evidence: r.evidence, confidence: r.confidence, shared: [] })), meta: JSON.parse(m.value) as AiStoryMeta }
}
