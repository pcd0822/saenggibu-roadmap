import { describe, expect, it } from 'vitest'
import { getSettings, getStudent, insertStudent, listStudents, listTables, openDb, removeVirtualStudents, setSettings, type SeedStudent } from '../src/main/db'
import seed from '../sample-data/virtual-students.json'

const students = (seed as { students: SeedStudent[] }).students

describe('로컬 DB', () => {
  it('프롬프트 9장의 표 16개를 만든다', () => {
    const db = openDb(':memory:')
    const want = ['students', 'terms', 'records', 'record_units', 'unit_links', 'competency_assessments', 'grades', 'courses', 'cutoffs', 'roadmap_items', 'counseling_logs', 'deliverables', 'docs', 'chunks', 'settings', 'process_timings']
    const have = listTables(db)
    for (const t of want) expect(have).toContain(t)
  })

  it('기준 시점 이후 기록·성적을 돌려주지 않는다', () => {
    const db = openDb(':memory:')
    const id = insertStudent(db, students[0], true)
    const full = getStudent(db, id, 6)!
    const cut = getStudent(db, id, 4)!
    expect(full.records.some((r) => r.termIndex > 4)).toBe(true)
    expect(cut.records.every((r) => r.termIndex <= 4)).toBe(true)
    expect(cut.grades.every((g) => g.termIndex <= 4)).toBe(true)
    // 기준 시점 뒤에 이수한 과목은 '이수 예정'으로 보인다
    expect(cut.courses.find((c) => c.subject === '생명과학Ⅱ')?.status).toBe('이수예정')
  })

  it('세 글자 검색(FTS5 trigram)이 한글에서 된다', () => {
    const db = openDb(':memory:')
    db.prepare("INSERT INTO docs(rel_path, hash) VALUES ('01_입결/a.md', 'x')").run()
    db.prepare("INSERT INTO chunks(id, doc_id, ord, body) VALUES (1, 1, 0, '건국대학교 KU지역균형 최종등록자 70%컷')").run()
    db.exec("INSERT INTO chunks_fts(rowid, body) SELECT id, body FROM chunks")
    const hit = db.prepare('SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH ?').all('지역균형')
    expect(hit).toHaveLength(1)
  })

  it('설정 저장과 가상 학생 지우기', () => {
    const db = openDb(':memory:')
    expect(getSettings(db).gradeScale).toBe(9)
    expect(setSettings(db, { roadmapCapPerTerm: 3 }).roadmapCapPerTerm).toBe(3)
    insertStudent(db, students[0], true)
    insertStudent(db, { ...students[1], alias: '실제' }, false)
    removeVirtualStudents(db)
    expect(listStudents(db).map((s) => s.alias)).toEqual(['실제'])
  })
})
