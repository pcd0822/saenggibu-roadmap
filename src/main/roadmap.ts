// 학기별 로드맵 항목. 기준 시점 뒤의 남은 학기에만 놓는다. 학기마다 개수 상한(설정)을 둔다.
import type { DatabaseSync } from 'node:sqlite'
import type { Area } from '@shared/types'
import { AREAS } from '@shared/types'

export type RoadmapStatus = '예정' | '진행' | '완료' | '보류'
export interface RoadmapItem {
  id: number
  termIndex: number
  area: Area
  title: string
  basis: string | null
  linkedRecordIds: number[]
  competency: string | null
  status: RoadmapStatus
  sort: number
}

export function listRoadmap(db: DatabaseSync, studentId: number): RoadmapItem[] {
  const rows = db.prepare('SELECT * FROM roadmap_items WHERE student_id = ? ORDER BY term_index, sort, id').all(studentId) as unknown as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as number,
    termIndex: r.term_index as number,
    area: r.area as Area,
    title: r.title as string,
    basis: (r.basis as string | null) ?? null,
    linkedRecordIds: r.linked_record_ids ? (JSON.parse(r.linked_record_ids as string) as number[]) : [],
    competency: (r.competency as string | null) ?? null,
    status: r.status as RoadmapStatus,
    sort: r.sort as number
  }))
}

function countIn(db: DatabaseSync, studentId: number, termIndex: number, exceptId?: number): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM roadmap_items WHERE student_id = ? AND term_index = ? AND id != ?').get(studentId, termIndex, exceptId ?? -1) as { n: number }).n
}

function checkItem(i: { termIndex: number; area: Area; title: string }): void {
  if (!(i.termIndex >= 1 && i.termIndex <= 6)) throw new Error('학기가 잘못되었습니다.')
  if (!AREAS.includes(i.area)) throw new Error('영역이 잘못되었습니다.')
  if (!i.title.trim()) throw new Error('활동 이름을 넣어 주세요.')
}

export function addRoadmap(db: DatabaseSync, studentId: number, cap: number, i: Omit<RoadmapItem, 'id' | 'sort' | 'status'> & { status?: RoadmapStatus }): number {
  checkItem(i)
  if (countIn(db, studentId, i.termIndex) >= cap) throw new Error(`이 학기에는 이미 ${cap}개가 있습니다. 상한은 설정에서 바꿀 수 있습니다.`)
  const sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM roadmap_items WHERE student_id = ? AND term_index = ?').get(studentId, i.termIndex) as { s: number }).s
  const r = db
    .prepare('INSERT INTO roadmap_items(student_id, term_index, area, title, basis, linked_record_ids, competency, status, sort) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(studentId, i.termIndex, i.area, i.title.trim().slice(0, 120), i.basis?.slice(0, 500) ?? null, JSON.stringify(i.linkedRecordIds ?? []), i.competency ?? null, i.status ?? '예정', sort)
  return Number(r.lastInsertRowid)
}

export function updateRoadmap(db: DatabaseSync, studentId: number, cap: number, id: number, patch: Partial<Omit<RoadmapItem, 'id'>>): void {
  const cur = listRoadmap(db, studentId).find((x) => x.id === id)
  if (!cur) throw new Error('항목을 찾지 못했습니다.')
  const next = { ...cur, ...patch }
  checkItem(next)
  if (next.termIndex !== cur.termIndex && countIn(db, studentId, next.termIndex, id) >= cap) throw new Error(`옮길 학기에 이미 ${cap}개가 있습니다.`)
  if (next.termIndex !== cur.termIndex && patch.sort == null)
    next.sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM roadmap_items WHERE student_id = ? AND term_index = ?').get(studentId, next.termIndex) as { s: number }).s
  db.prepare('UPDATE roadmap_items SET term_index = ?, area = ?, title = ?, basis = ?, linked_record_ids = ?, competency = ?, status = ?, sort = ? WHERE id = ? AND student_id = ?').run(
    next.termIndex,
    next.area,
    next.title.trim().slice(0, 120),
    next.basis,
    JSON.stringify(next.linkedRecordIds),
    next.competency,
    next.status,
    next.sort,
    id,
    studentId
  )
}

export function deleteRoadmap(db: DatabaseSync, studentId: number, id: number): void {
  db.prepare('DELETE FROM roadmap_items WHERE id = ? AND student_id = ?').run(id, studentId)
}
