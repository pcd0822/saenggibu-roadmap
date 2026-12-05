// 상담 일지. 로컬 DB 에만 둔다(외부 전송 없음). 로드맵 항목과 이을 수 있다.
import type { DatabaseSync } from 'node:sqlite'

export interface CounselLog {
  id: number
  date: string // YYYY-MM-DD
  attendees: string | null
  discussion: string | null
  agreements: string | null
  tasks: string | null // 줄마다 한 가지
  nextDate: string | null
  roadmapItemIds: number[]
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function listLogs(db: DatabaseSync, sid: number): CounselLog[] {
  const rows = db.prepare('SELECT * FROM counseling_logs WHERE student_id = ? ORDER BY date DESC, id DESC').all(sid) as unknown as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: r.id as number,
    date: r.date as string,
    attendees: (r.attendees as string | null) ?? null,
    discussion: (r.discussion as string | null) ?? null,
    agreements: (r.agreements as string | null) ?? null,
    tasks: (r.tasks as string | null) ?? null,
    nextDate: (r.next_date as string | null) ?? null,
    roadmapItemIds: r.roadmap_item_ids ? (JSON.parse(r.roadmap_item_ids as string) as number[]) : []
  }))
}

export function saveLog(db: DatabaseSync, sid: number, log: Omit<CounselLog, 'id'> & { id?: number | null }): number {
  if (!DATE.test(log.date)) throw new Error('상담 날짜를 넣어 주세요.')
  if (log.nextDate && !DATE.test(log.nextDate)) throw new Error('다음 상담 날짜 형식이 잘못되었습니다.')
  if (log.nextDate && log.nextDate < log.date) throw new Error('다음 상담 날짜가 상담 날짜보다 앞섭니다.')
  const clip = (s: string | null, n: number): string | null => (s && s.trim() ? s.trim().slice(0, n) : null)
  const vals = [log.date, clip(log.attendees, 200), clip(log.discussion, 4000), clip(log.agreements, 2000), clip(log.tasks, 2000), log.nextDate || null, JSON.stringify(log.roadmapItemIds ?? [])]
  if (log.id) {
    db.prepare('UPDATE counseling_logs SET date = ?, attendees = ?, discussion = ?, agreements = ?, tasks = ?, next_date = ?, roadmap_item_ids = ? WHERE id = ? AND student_id = ?').run(...vals, log.id, sid)
    return log.id
  }
  return Number(db.prepare('INSERT INTO counseling_logs(student_id, date, attendees, discussion, agreements, tasks, next_date, roadmap_item_ids) VALUES (?,?,?,?,?,?,?,?)').run(sid, ...vals).lastInsertRowid)
}

export function deleteLog(db: DatabaseSync, sid: number, id: number): void {
  db.prepare('DELETE FROM counseling_logs WHERE id = ? AND student_id = ?').run(id, sid)
}
