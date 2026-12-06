// 로컬 SQLite 저장소. Node 내장 node:sqlite(DatabaseSync)를 쓴다 — 별도 빌드가 필요 없고 FTS5 trigram 이 된다.
// 학생 데이터는 사용자 PC 앱 데이터 폴더의 이 파일에만 있다(클라우드 동기화 없음).
//
// 기준 시점 원칙: 학기가 있는 모든 조회는 asOf(학기 순번 1~6)를 받아 term_index <= asOf 만 돌려준다.
// 이 파일의 함수 밖에서 학기 표를 직접 읽지 않는다.
import { DatabaseSync } from 'node:sqlite'
import type {
  Area,
  CourseRow,
  Curriculum,
  GradeRow,
  OriginalDiagnosis,
  RecordRow,
  Settings,
  StudentDetail,
  StudentSummary
} from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'

export const SCHEMA_VERSION = 3

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY,
  alias TEXT NOT NULL,                 -- 화면 표시용 가명
  real_name_enc BLOB,                  -- 실명(선택). 화면 잠금·가명 처리 대상. 외부 전송 금지
  hope_career TEXT NOT NULL DEFAULT '',
  curriculum TEXT NOT NULL DEFAULT '2022' CHECK (curriculum IN ('2015','2022')),
  is_virtual INTEGER NOT NULL DEFAULT 0,
  profile_type TEXT,
  original_json TEXT,                  -- 컨설팅 PDF 원본 진단(앱 분석과 분리)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS terms (
  term_index INTEGER PRIMARY KEY CHECK (term_index BETWEEN 1 AND 6),
  grade INTEGER NOT NULL,
  semester INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  term_index INTEGER NOT NULL REFERENCES terms(term_index),
  area TEXT NOT NULL CHECK (area IN ('교과세특','자율','동아리','진로','행동특성')),
  subject TEXT,
  text TEXT NOT NULL,
  source_ref TEXT
);

CREATE TABLE IF NOT EXISTS record_units (
  id INTEGER PRIMARY KEY,
  record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  term_index INTEGER NOT NULL,
  keywords TEXT,            -- JSON 배열
  question TEXT,
  activity_type TEXT,
  competency_tags TEXT,     -- JSON 배열
  span_start INTEGER, span_end INTEGER   -- 원문 위치(글자 범위)
);

CREATE TABLE IF NOT EXISTS unit_links (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  from_unit INTEGER NOT NULL REFERENCES record_units(id) ON DELETE CASCADE,
  to_unit INTEGER NOT NULL REFERENCES record_units(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('주제심화','동기탐구','교과융합','진로일관','역량반복')),
  evidence TEXT NOT NULL,
  confidence TEXT NOT NULL CHECK (confidence IN ('높음','중간','낮음'))
);

CREATE TABLE IF NOT EXISTS competency_assessments (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  as_of INTEGER NOT NULL,
  item TEXT NOT NULL,                    -- 세부 항목(학업성취도 등)
  level TEXT NOT NULL CHECK (level IN ('강점','보통','보완')),
  source TEXT NOT NULL CHECK (source IN ('ai','teacher')),
  evidence_ids TEXT,                     -- JSON 배열(record id)
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))  -- 이력: 행을 지우지 않고 쌓는다
);

CREATE TABLE IF NOT EXISTS grades (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  term_index INTEGER NOT NULL REFERENCES terms(term_index),
  subject TEXT NOT NULL,
  subject_group TEXT NOT NULL,
  credits REAL NOT NULL,
  rank INTEGER, raw_score REAL, mean REAL, std_dev REAL, achievement TEXT, enrolled INTEGER
);

CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  term_index INTEGER NOT NULL REFERENCES terms(term_index),
  status TEXT NOT NULL CHECK (status IN ('이수','이수예정'))
);

CREATE TABLE IF NOT EXISTS cutoffs (
  id INTEGER PRIMARY KEY,
  year INTEGER NOT NULL, university TEXT NOT NULL, department TEXT NOT NULL, track TEXT NOT NULL,
  quota INTEGER, cut50 REAL, cut70 REAL,
  doc_id INTEGER REFERENCES docs(id), source_page TEXT,
  verified INTEGER NOT NULL DEFAULT 0,    -- 교사 확인 전에는 비교에 쓰지 않거나 '미확인'으로 표시
  method TEXT NOT NULL DEFAULT 'rule',    -- 읽은 방법: rule(규칙) · ai(AI 정리)
  source_label TEXT                       -- 컷으로 읽은 원문 열 이름
);

CREATE TABLE IF NOT EXISTS roadmap_items (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  term_index INTEGER NOT NULL, area TEXT NOT NULL, title TEXT NOT NULL,
  basis TEXT, linked_record_ids TEXT, competency TEXT,
  status TEXT NOT NULL DEFAULT '예정' CHECK (status IN ('예정','진행','완료','보류')),
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS counseling_logs (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  date TEXT NOT NULL, attendees TEXT, discussion TEXT, agreements TEXT,
  tasks TEXT, next_date TEXT, roadmap_item_ids TEXT
);

CREATE TABLE IF NOT EXISTS deliverables (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('상담카드','가이드북','학습지')),
  as_of INTEGER NOT NULL, options_json TEXT, file_path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS docs (
  id INTEGER PRIMARY KEY,
  rel_path TEXT NOT NULL UNIQUE, hash TEXT NOT NULL, kind TEXT,
  year INTEGER, university TEXT, doc_type TEXT,
  included INTEGER NOT NULL DEFAULT 1, indexed_at TEXT,
  pages INTEGER, error TEXT
);

CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY,
  doc_id INTEGER NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
  page TEXT, ord INTEGER NOT NULL, body TEXT NOT NULL
);
-- 자료별 조각 수·지우기가 조각 전체를 훑지 않게(자료 593개·조각 5.5만 개에서 목록 21.7초 → 1ms, 2026-12-06)
CREATE INDEX IF NOT EXISTS chunks_doc ON chunks(doc_id);
CREATE INDEX IF NOT EXISTS cutoffs_doc ON cutoffs(doc_id);
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(body, content='chunks', content_rowid='id', tokenize='trigram');

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS process_timings (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  step TEXT NOT NULL CHECK (step IN ('diagnose','analyze','counsel','content')),
  started_at TEXT NOT NULL, ended_at TEXT, seconds REAL   -- 학생 식별 정보 없음
);
`

export function openDb(file: string): DatabaseSync {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;')
  db.exec(SCHEMA)
  migrate(db)
  const ins = db.prepare('INSERT OR IGNORE INTO terms(term_index, grade, semester) VALUES (?,?,?)')
  for (let i = 1; i <= 6; i++) ins.run(i, Math.ceil(i / 2), i % 2 === 1 ? 1 : 2)
  db.prepare("INSERT OR IGNORE INTO meta(key, value) VALUES ('schema_version', ?)").run(String(SCHEMA_VERSION))
  return db
}

/** 예전 판 DB 에 새 열을 더한다(지우지 않음). */
function migrate(db: DatabaseSync): void {
  const cols = (t: string): string[] => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name)
  const docs = cols('docs')
  if (!docs.includes('pages')) db.exec('ALTER TABLE docs ADD COLUMN pages INTEGER')
  if (!docs.includes('error')) db.exec('ALTER TABLE docs ADD COLUMN error TEXT')
  const cut = cols('cutoffs')
  if (!cut.includes('method')) db.exec("ALTER TABLE cutoffs ADD COLUMN method TEXT NOT NULL DEFAULT 'rule'")
  if (!cut.includes('source_label')) db.exec('ALTER TABLE cutoffs ADD COLUMN source_label TEXT')
  db.prepare("INSERT INTO meta(key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(SCHEMA_VERSION))
}

// ---------- 설정 ----------
export function getSettings(db: DatabaseSync): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  const s: Settings = { ...DEFAULT_SETTINGS }
  for (const r of rows) if (r.key in s) (s as unknown as Record<string, unknown>)[r.key] = JSON.parse(r.value)
  return s
}

export function setSettings(db: DatabaseSync, patch: Partial<Settings>): Settings {
  const up = db.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  for (const [k, v] of Object.entries(patch)) {
    if (k in DEFAULT_SETTINGS) up.run(k, JSON.stringify(v))
  }
  return getSettings(db)
}

// ---------- 학생 ----------
interface StudentRowRaw {
  id: number; alias: string; hope_career: string; curriculum: Curriculum
  is_virtual: number; profile_type: string | null; last_term: number | null
}

export function listStudents(db: DatabaseSync, opts: { virtual?: boolean } = {}): StudentSummary[] {
  const where = opts.virtual === undefined ? '' : 'WHERE s.is_virtual = ' + (opts.virtual ? 1 : 0)
  const rows = db
    .prepare(
      `SELECT s.id, s.alias, s.hope_career, s.curriculum, s.is_virtual, s.profile_type,
              (SELECT MAX(term_index) FROM records r WHERE r.student_id = s.id) AS last_term
         FROM students s ${where} ORDER BY s.alias`
    )
    .all() as unknown as StudentRowRaw[]
  return rows.map((r) => ({
    id: r.id, alias: r.alias, hopeCareer: r.hope_career, curriculum: r.curriculum,
    isVirtual: !!r.is_virtual, profileType: r.profile_type, lastTermIndex: r.last_term ?? 0
  }))
}

/** 기준 시점까지의 학생 기록. asOf 이후 학기는 절대 돌려주지 않는다. */
export function getStudent(db: DatabaseSync, id: number, asOf: number): StudentDetail | null {
  const s = listStudents(db).find((x) => x.id === id)
  if (!s) return null
  const records = (db
    .prepare('SELECT id, student_id, term_index, area, subject, text, source_ref FROM records WHERE student_id = ? AND term_index <= ? ORDER BY term_index, id')
    .all(id, asOf) as unknown as Array<{ id: number; student_id: number; term_index: number; area: Area; subject: string | null; text: string; source_ref: string | null }>)
    .map<RecordRow>((r) => ({ id: r.id, studentId: r.student_id, termIndex: r.term_index, area: r.area, subject: r.subject, text: r.text, sourceRef: r.source_ref }))
  const grades = (db
    .prepare('SELECT * FROM grades WHERE student_id = ? AND term_index <= ? ORDER BY term_index, id')
    .all(id, asOf) as unknown as Array<Record<string, unknown>>)
    .map<GradeRow>((g) => ({
      id: g.id as number, studentId: g.student_id as number, termIndex: g.term_index as number,
      subject: g.subject as string, subjectGroup: g.subject_group as string, credits: g.credits as number,
      rank: g.rank as number | null, rawScore: g.raw_score as number | null, mean: g.mean as number | null,
      stdDev: g.std_dev as number | null, achievement: g.achievement as string | null
    }))
  // 이수 과목은 모두 보여 주되, 기준 시점 뒤 학기의 과목은 '이수 예정'으로 바꿔 보인다(그 시점에는 아직 계획이므로).
  const courses = (db
    .prepare("SELECT id, student_id, subject, term_index, status FROM courses WHERE student_id = ? ORDER BY term_index, subject")
    .all(id) as unknown as Array<{ id: number; student_id: number; subject: string; term_index: number; status: CourseRow['status'] }>)
    .map<CourseRow>((c) => ({
      id: c.id, studentId: c.student_id, subject: c.subject, termIndex: c.term_index,
      status: c.term_index > asOf ? '이수예정' : c.status
    }))
  const raw = db.prepare('SELECT original_json FROM students WHERE id = ?').get(id) as { original_json: string | null }
  const original = raw.original_json ? (JSON.parse(raw.original_json) as OriginalDiagnosis) : null
  return { student: s, asOf, records, grades, courses, original }
}

// ---------- 가상 학생 넣기 ----------
export interface SeedStudent {
  alias: string
  hopeCareer: string
  curriculum: Curriculum
  profileType: string
  original?: OriginalDiagnosis
  records: { termIndex: number; area: Area; subject?: string; text: string; sourceRef?: string }[]
  grades: { termIndex: number; subject: string; subjectGroup: string; credits: number; rank: number | null }[]
  courses: { subject: string; termIndex: number; status: '이수' | '이수예정' }[]
}

export function insertStudent(db: DatabaseSync, s: SeedStudent, isVirtual: boolean): number {
  db.exec('BEGIN')
  try {
    const r = db
      .prepare('INSERT INTO students(alias, hope_career, curriculum, is_virtual, profile_type, original_json) VALUES (?,?,?,?,?,?)')
      .run(s.alias, s.hopeCareer, s.curriculum, isVirtual ? 1 : 0, s.profileType, s.original ? JSON.stringify(s.original) : null)
    const id = Number(r.lastInsertRowid)
    const ir = db.prepare('INSERT INTO records(student_id, term_index, area, subject, text, source_ref) VALUES (?,?,?,?,?,?)')
    for (const x of s.records) ir.run(id, x.termIndex, x.area, x.subject ?? null, x.text, x.sourceRef ?? null)
    const ig = db.prepare('INSERT INTO grades(student_id, term_index, subject, subject_group, credits, rank) VALUES (?,?,?,?,?,?)')
    for (const g of s.grades) ig.run(id, g.termIndex, g.subject, g.subjectGroup, g.credits, g.rank)
    const ic = db.prepare('INSERT INTO courses(student_id, subject, term_index, status) VALUES (?,?,?,?)')
    for (const c of s.courses) ic.run(id, c.subject, c.termIndex, c.status)
    db.exec('COMMIT')
    return id
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function removeVirtualStudents(db: DatabaseSync): void {
  db.prepare('DELETE FROM students WHERE is_virtual = 1').run()
}

// ---------- 단계별 소요 시간(연구 기록, 학생 정보 없음) ----------
export function recordTiming(db: DatabaseSync, sessionId: string, step: string, startedAt: string, endedAt: string): void {
  const seconds = (Date.parse(endedAt) - Date.parse(startedAt)) / 1000
  if (seconds < 1) return
  db.prepare('INSERT INTO process_timings(session_id, step, started_at, ended_at, seconds) VALUES (?,?,?,?,?)').run(sessionId, step, startedAt, endedAt, seconds)
}

export function listTables(db: DatabaseSync): string[] {
  return (db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'chunks_fts%' ORDER BY name").all() as { name: string }[]).map((r) => r.name)
}

// ---------- 학생 편집(M3) ----------
export interface EditableRecord {
  id?: number
  termIndex: number
  area: Area
  subject: string | null
  text: string
  sourceRef: string | null
}
export interface EditableGrade {
  termIndex: number
  subject: string
  subjectGroup: string
  credits: number
  rank: number | null
  rawScore?: number | null
  mean?: number | null
  stdDev?: number | null
  achievement?: string | null
  enrolled?: number | null
}
export interface EditableCourse {
  subject: string
  termIndex: number
  status: '이수' | '이수예정'
}
export interface StudentBasic {
  alias: string
  hopeCareer: string
  curriculum: Curriculum
  profileType?: string | null
  original?: OriginalDiagnosis | null
}
export interface StudentData {
  basic: StudentBasic
  records: EditableRecord[]
  grades: EditableGrade[]
  courses: EditableCourse[]
}

/** 실제 학생 가명: 학생 1, 학생 2 … 비어 있는 가장 작은 번호 */
export function nextAlias(db: DatabaseSync): string {
  const used = new Set((db.prepare('SELECT alias FROM students').all() as { alias: string }[]).map((r) => r.alias))
  for (let n = 1; ; n++) if (!used.has(`학생 ${n}`)) return `학생 ${n}`
}

function check(d: StudentData): void {
  if (!d.basic.alias.trim()) throw new Error('가명을 넣어 주세요.')
  for (const r of d.records) {
    if (!(r.termIndex >= 1 && r.termIndex <= 6)) throw new Error('기록의 학기가 잘못되었습니다.')
    if (!r.text.trim()) throw new Error('빈 기록이 있습니다. 지우거나 내용을 넣어 주세요.')
  }
  for (const g of d.grades) {
    if (!(g.termIndex >= 1 && g.termIndex <= 6)) throw new Error('성적의 학기가 잘못되었습니다.')
    if (!g.subject.trim()) throw new Error('과목 이름이 빈 성적이 있습니다.')
    if (g.rank != null && !(g.rank >= 1 && g.rank <= 9)) throw new Error(`${g.subject} 석차등급은 1~9 입니다.`)
  }
}

/** 학생 한 명의 기본 정보·기록·성적·이수 과목을 저장한다. 기존 기록은 id 로 고치고, 빠진 기록만 지운다(분석 연결 유지). */
export function saveStudentData(db: DatabaseSync, id: number | null, d: StudentData, opts: { isVirtual?: boolean; realNameEnc?: Uint8Array | null } = {}): number {
  check(d)
  db.exec('BEGIN')
  try {
    let sid = id
    const orig = d.basic.original ? JSON.stringify(d.basic.original) : null
    if (sid == null) {
      const r = db
        .prepare('INSERT INTO students(alias, hope_career, curriculum, is_virtual, profile_type, original_json, real_name_enc) VALUES (?,?,?,?,?,?,?)')
        .run(d.basic.alias.trim(), d.basic.hopeCareer.trim(), d.basic.curriculum, opts.isVirtual ? 1 : 0, d.basic.profileType ?? null, orig, opts.realNameEnc ?? null)
      sid = Number(r.lastInsertRowid)
    } else {
      db.prepare('UPDATE students SET alias = ?, hope_career = ?, curriculum = ?, original_json = ? WHERE id = ?').run(d.basic.alias.trim(), d.basic.hopeCareer.trim(), d.basic.curriculum, orig, sid)
    }
    const keep = d.records.filter((r) => r.id != null).map((r) => r.id as number)
    const existing = (db.prepare('SELECT id FROM records WHERE student_id = ?').all(sid) as { id: number }[]).map((r) => r.id)
    const del = db.prepare('DELETE FROM records WHERE id = ? AND student_id = ?')
    for (const e of existing) if (!keep.includes(e)) del.run(e, sid)
    const upd = db.prepare('UPDATE records SET term_index = ?, area = ?, subject = ?, text = ?, source_ref = ? WHERE id = ? AND student_id = ?')
    const ins = db.prepare('INSERT INTO records(student_id, term_index, area, subject, text, source_ref) VALUES (?,?,?,?,?,?)')
    for (const r of d.records) {
      const vals = [r.termIndex, r.area, r.subject?.trim() || null, r.text.trim(), r.sourceRef ?? null] as const
      if (r.id != null) upd.run(...vals, r.id, sid)
      else ins.run(sid, ...vals)
    }
    db.prepare('DELETE FROM grades WHERE student_id = ?').run(sid)
    const ig = db.prepare('INSERT INTO grades(student_id, term_index, subject, subject_group, credits, rank, raw_score, mean, std_dev, achievement, enrolled) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    for (const g of d.grades)
      ig.run(sid, g.termIndex, g.subject.trim(), g.subjectGroup.trim() || '기타', g.credits || 0, g.rank ?? null, g.rawScore ?? null, g.mean ?? null, g.stdDev ?? null, g.achievement ?? null, g.enrolled ?? null)
    db.prepare('DELETE FROM courses WHERE student_id = ?').run(sid)
    const ic = db.prepare('INSERT INTO courses(student_id, subject, term_index, status) VALUES (?,?,?,?)')
    const seen = new Set<string>()
    for (const c of d.courses) {
      const k = c.subject.trim() + '@' + c.termIndex
      if (!c.subject.trim() || seen.has(k)) continue
      seen.add(k)
      ic.run(sid, c.subject.trim(), c.termIndex, c.status)
    }
    db.exec('COMMIT')
    return sid
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

/** 편집용 전체 자료(기준 시점 없이 모든 학기). 편집 화면에서만 쓴다. */
export function loadStudentData(db: DatabaseSync, id: number): StudentData | null {
  const d = getStudent(db, id, 6)
  if (!d) return null
  const courses = db.prepare('SELECT subject, term_index, status FROM courses WHERE student_id = ? ORDER BY term_index, subject').all(id) as unknown as Array<{ subject: string; term_index: number; status: '이수' | '이수예정' }>
  return {
    basic: { alias: d.student.alias, hopeCareer: d.student.hopeCareer, curriculum: d.student.curriculum, profileType: d.student.profileType, original: d.original },
    records: d.records.map((r) => ({ id: r.id, termIndex: r.termIndex, area: r.area, subject: r.subject, text: r.text, sourceRef: r.sourceRef })),
    grades: d.grades.map((g) => ({ termIndex: g.termIndex, subject: g.subject, subjectGroup: g.subjectGroup, credits: g.credits, rank: g.rank, rawScore: g.rawScore, mean: g.mean, stdDev: g.stdDev, achievement: g.achievement })),
    courses: courses.map((c) => ({ subject: c.subject, termIndex: c.term_index, status: c.status }))
  }
}

export function deleteStudent(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM students WHERE id = ?').run(id)
}
