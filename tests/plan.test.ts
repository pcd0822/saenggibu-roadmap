import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import seed from '../sample-data/virtual-students.json'
import type { SeedStudent } from '../src/main/db'
import { openDb, insertStudent, getStudent } from '../src/main/db'
import { extractCutoffs, refreshCutoffs, updateCutoff } from '../src/agent/cutoffs'
import { indexFolder } from '../src/agent/indexer'
import { queryCutoffs } from '../src/agent/library'
import { calcPosition } from '../src/core/position'
import { suggestInquiries, missingCourses } from '../src/core/inquiry'
import { addRoadmap, listRoadmap, updateRoadmap } from '../src/main/roadmap'

const students = (seed as { students: SeedStudent[] }).students

describe('입결 뽑기', () => {
  it('md·xlsx·csv 꼴 표에서 50%·70% 열만 컷으로 읽는다', () => {
    const md = '| 대학 | 학과 | 전형 | 50% 컷 | 70% 컷 |\n|---|---|---|---|---|\n| 가대학교 | 가학과 | 종합 | 2.1 | 2.4 |\n|  | 나학과 | 교과 | 1.8 | 12 |'
    const xlsx = '대학 | 모집단위 | 전형 | 모집인원 | 70%컷\n나대학교 | 다학과 | 종합 | 10 | 3.2'
    const csv = '학년도,대학,학과,전형,50%\n2025,다대학교,라학과,교과,"2.5"'
    const avg = '| 대학 | 학과 | 전형 | 최종 등록자 평균 |\n|---|---|---|---|\n| 가대학교 | 가학과 | 정시 | 2.3 |'
    const r = extractCutoffs(
      [
        { page: '1쪽', text: md },
        { page: 'Sheet1', text: xlsx },
        { page: '1쪽', text: csv },
        { page: '2쪽', text: avg }
      ],
      2026
    )
    expect(r.rows).toHaveLength(4)
    expect(r.rows[1]).toMatchObject({ university: '가대학교', department: '나학과', cut50: 1.8, cut70: null }) // 빈 대학 칸은 위 줄을 잇고, 9 넘는 값은 버림
    expect(r.rows[2]).toMatchObject({ university: '나대학교', cut50: null, cut70: 3.2, quota: 10, year: 2026 })
    expect(r.rows[3]).toMatchObject({ year: 2025, cut50: 2.5 })
    expect(r.notes.join(' ')).toContain('컷 열이 없는 표')
  })

  it('자료 폴더에서 뽑고, 확인한 줄은 다시 뽑아도 지키며, 확인 전에는 미확인', async () => {
    const db = openDb(':memory:')
    const root = resolve('sample-data/reference')
    await indexFolder(db, root, () => {})
    const r1 = await refreshCutoffs(db, root)
    expect(r1.added).toBeGreaterThanOrEqual(18)
    const rows = queryCutoffs(db, { department: '생명공학', limit: 50 })
    expect(rows).toHaveLength(1)
    expect(calcPosition(2.0, rows[0]).band).toBe('미확인')
    updateCutoff(db, rows[0].id, { verified: true, cut50: 2.2 })
    const r2 = await refreshCutoffs(db, root)
    expect(r2.kept).toBe(1)
    const again = queryCutoffs(db, { department: '생명공학', limit: 50 })
    expect(again).toHaveLength(1)
    expect(again[0]).toMatchObject({ verified: true, cut50: 2.2 })
    expect(calcPosition(1.8, again[0]).band).toBe('안정')
    expect(() => updateCutoff(db, rows[0].id, { cut70: 15 })).toThrow('1~9')
  })
})

describe('탐구 아이디어·로드맵', () => {
  const db = openDb(':memory:')
  const ids = students.map((s) => insertStudent(db, s, true))
  const d = (alias: string, asOf: number) => getStudent(db, ids[students.findIndex((s) => s.alias === alias)], asOf)!

  it('앞으로 들을 과목과 근거 기록으로 세 단계 아이디어를 만든다(생기부 문장 아님)', () => {
    const c = d('학생C', 4)
    const ideas = suggestInquiries(c.records, c.courses, c.student.hopeCareer, 4)
    expect(ideas.length).toBeGreaterThan(0)
    for (const i of ideas) {
      expect(i.termIndex).toBeGreaterThan(4)
      expect(i.steps).toHaveLength(3)
      if (i.start) expect(c.records.some((r) => r.id === i.start!.recordId && r.termIndex <= 4)).toBe(true)
      expect(i.steps.join(' ')).not.toMatch(/함\.$|임\.$/) // 기재 문체(~함)로 쓰지 않는다
    }
    expect(ideas[0].target).toBe('진로') // 관련 과목이 먼저
  })

  it('관련 과목 가운데 이수 계획이 없는 것을 찾는다', () => {
    const h = d('학생H', 6)
    expect(missingCourses(h.courses, h.student.hopeCareer)).toEqual(['독서', '언어와 매체', '화법과 작문'])
  })

  it('로드맵은 학기마다 상한을 지킨다', () => {
    const sid = ids[0]
    for (let k = 0; k < 2; k++) addRoadmap(db, sid, 2, { termIndex: 6, area: '진로', title: `활동 ${k}`, basis: null, linkedRecordIds: [], competency: null })
    expect(() => addRoadmap(db, sid, 2, { termIndex: 6, area: '진로', title: '하나 더', basis: null, linkedRecordIds: [], competency: null })).toThrow('2개')
    const id = addRoadmap(db, sid, 2, { termIndex: 5, area: '동아리', title: '옮길 것', basis: null, linkedRecordIds: [1], competency: '탐구력' })
    expect(() => updateRoadmap(db, sid, 2, id, { termIndex: 6 })).toThrow('옮길 학기')
    updateRoadmap(db, sid, 3, id, { termIndex: 6, status: '진행' })
    expect(listRoadmap(db, sid).find((x) => x.id === id)).toMatchObject({ termIndex: 6, status: '진행', linkedRecordIds: [1] })
  })
})

describe('조사', () => {
  it('받침에 맞춰 로·으로를 붙인다', async () => {
    const { ro } = await import('../src/core/inquiry')
    expect(['수학', '정보', '문학', '물리학Ⅰ', '언어와 매체'].map(ro)).toEqual(['으로', '로', '으로', '로', '로'])
  })
})
