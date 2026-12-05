import { describe, expect, it } from 'vitest'
import seed from '../sample-data/virtual-students.json'
import type { SeedStudent } from '../src/main/db'
import { openDb, insertStudent, getStudent } from '../src/main/db'
import { analyzeStory, keywords } from '../src/core/storyline'
import { suggestItems, compScore } from '../src/core/competency'

const students = (seed as { students: SeedStudent[] }).students
const db = openDb(':memory:')
const ids = students.map((s) => insertStudent(db, s, true))
const detail = (alias: string, asOf = 6) => getStudent(db, ids[students.findIndex((s) => s.alias === alias)], asOf)!

describe('규칙 분석: 기록 연결', () => {
  it('조사를 떼고 낱말을 뽑는다', () => {
    expect(keywords('하천의 탁도를 계절별로 재는 활동에서 하천 물을')).toContain('하천')
  })

  it('진로 일관형 학생은 연결이 많고, 기록 공백형 학생은 고립 기록이 많다', () => {
    const e = detail('학생E')
    const d = detail('학생D')
    const re = analyzeStory(e.records, e.student.hopeCareer)
    const rd = analyzeStory(d.records, d.student.hopeCareer)
    expect(re.metrics.links).toBeGreaterThan(rd.metrics.links)
    expect(re.metrics.careerRate).toBeGreaterThan(0.5)
    expect(re.metrics.longestChain).toBeGreaterThanOrEqual(3)
    // 모든 연결은 앞 학기에서 뒤 학기로, 근거 낱말이 붙는다
    const byId = new Map(e.records.map((r) => [r.id, r]))
    for (const l of re.links) {
      expect(byId.get(l.from)!.termIndex).toBeLessThanOrEqual(byId.get(l.to)!.termIndex)
      expect(l.evidence).toMatch(/^공통 낱말: /)
      for (const w of l.shared.slice(0, 1)) expect(byId.get(l.from)!.text + byId.get(l.to)!.text).toContain(w)
    }
    console.log('E', re.metrics.links, re.links.map((l) => l.kind + ':' + l.shared.slice(0, 3).join('/')).slice(0, 8).join(' | '))
    console.log('D', rd.metrics, rd.links.map((l) => l.kind + ':' + l.shared.join('/')).join(' | '))
  })

  it('기준 시점을 앞당기면 뒤 학기 기록은 분석에 들어가지 않는다', () => {
    const e2 = detail('학생E', 2)
    const r = analyzeStory(e2.records, e2.student.hopeCareer)
    expect(e2.records.every((x) => x.termIndex <= 2)).toBe(true)
    expect(r.units.every((u) => u.termIndex <= 2)).toBe(true)
  })
})

describe('규칙 분석: 3역량 세부 항목', () => {
  it('11개 항목에 수준과 근거를 낸다', () => {
    const f = detail('학생F')
    const s = suggestItems(f.records, f.grades, f.courses, f.student.hopeCareer, 6)
    expect(s).toHaveLength(11)
    const care = s.find((x) => x.item === '나눔과 배려')!
    expect(care.level).toBe('강점')
    expect(care.evidenceIds.length).toBeGreaterThanOrEqual(3)
    for (const x of s) console.log(x.item, x.level, x.evidenceIds.length)
  })

  it('성적 상승형은 학업성취도 근거에 오름을 적는다', () => {
    const c = detail('학생C')
    const s = suggestItems(c.records, c.grades, c.courses, c.student.hopeCareer, 6)
    expect(s.find((x) => x.item === '학업성취도')!.reason).toContain('올랐습니다')
    expect(s.find((x) => x.item === '전공 관련 교과 이수 노력')!.level).toBe('강점')
  })

  it('수준을 축 값으로 바꾼다', () => {
    expect(compScore(['강점', '강점', '강점'])).toBe(100)
    expect(compScore(['보완'])).toBe(33)
    expect(compScore([])).toBeNull()
  })
})

import { analyzeWithAi } from '../src/agent/analyzeAi'
import type { Provider } from '../src/agent/providers/types'
import { addAssessment, currentAssessments, listAssessments, loadAiLinks, saveAiLinks } from '../src/main/assess'

describe('AI 분석(가짜 공급자)과 판정 이력', () => {
  it('보낸 글은 가명 처리되고, 없는 번호·시간 역행·원문에 없는 인용은 뺀다', async () => {
    const e = detail('학생E')
    let sent = ''
    const fake: Provider = {
      id: 'fake',
      defaultModel: 'f',
      ping: async () => {},
      run: async (req) => {
        sent = req.user
        const r1 = e.records[0].text.slice(0, 8)
        await req.callTool('submit_analysis', {
          links: [
            { from: 1, to: 3, kind: '주제심화', evidence: r1, confidence: '높음' }, // 통과
            { from: 3, to: 1, kind: '주제심화', evidence: r1, confidence: '높음' }, // 시간 역행
            { from: 1, to: 99, kind: '교과융합', evidence: r1, confidence: '낮음' }, // 없는 번호
            { from: 1, to: 2, kind: '진로일관', evidence: '원문에 없는 문장', confidence: '중간' } // 지어낸 인용
          ],
          items: [{ item: '탐구력', level: '강점', evidence_ids: [1, 99], note: '측정 활동이 이어짐' }]
        })
        return { text: '', turns: 1 }
      }
    }
    const r = await analyzeWithAi({ alias: '학생E', hopeCareer: e.student.hopeCareer, asOf: 6, records: e.records, maskTerms: [{ text: '하천', kind: '기타' }] }, fake, 'f')
    expect(sent).not.toContain('하천') // 가명 처리 낱말로 지정한 말은 나가지 않는다
    expect(sent).toContain('R1 [')
    expect(r.ok).toBe(true)
    expect(r.links).toHaveLength(1)
    expect(r.links[0]).toMatchObject({ from: e.records[0].id, to: e.records[2].id })
    expect(r.dropped).toBe(3)
    expect(r.items[0].evidenceIds).toEqual([e.records[0].id])
  })

  it('AI 가 결과를 내지 않으면 실패로 알린다', async () => {
    const e = detail('학생E')
    const fake: Provider = { id: 'fake', defaultModel: 'f', ping: async () => {}, run: async () => ({ text: '좋습니다', turns: 1 }) }
    const r = await analyzeWithAi({ alias: '학생E', hopeCareer: '', asOf: 6, records: e.records, maskTerms: [] }, fake, 'f')
    expect(r.ok).toBe(false)
  })

  it('교사 판정이 쌓이고, 되돌리면 자동값으로 돌아간다', () => {
    const sid = ids[0]
    addAssessment(db, { studentId: sid, asOf: 6, item: '리더십', level: '강점', source: 'teacher', note: '학급 회의 진행' })
    addAssessment(db, { studentId: sid, asOf: 6, item: '리더십', level: '보통', source: 'teacher' })
    let cur = currentAssessments(listAssessments(db, sid), 6)
    expect(cur.teacher.get('리더십')!.level).toBe('보통')
    expect(currentAssessments(listAssessments(db, sid), 4).teacher.size).toBe(0) // 다른 기준 시점에는 쓰지 않음
    addAssessment(db, { studentId: sid, asOf: 6, item: '리더십', level: '보통', source: 'teacher', revert: true })
    cur = currentAssessments(listAssessments(db, sid), 6)
    expect(cur.teacher.has('리더십')).toBe(false)
    expect(listAssessments(db, sid).filter((r) => r.item === '리더십')).toHaveLength(3) // 이력은 지우지 않음
  })

  it('AI 연결은 학생마다 최근 한 번만 보관한다', () => {
    const e = detail('학생E')
    const texts = new Map(e.records.map((r) => [r.id, { termIndex: r.termIndex, text: r.text }]))
    const sid = e.student.id
    const meta = { at: 'x', asOf: 6, provider: 'fake', model: 'f', dropped: 0 }
    saveAiLinks(db, sid, [{ from: e.records[0].id, to: e.records[1].id, kind: '진로일관', evidence: '“하천”', confidence: '중간', shared: [] }], meta, texts)
    saveAiLinks(db, sid, [{ from: e.records[1].id, to: e.records[2].id, kind: '주제심화', evidence: '“측정”', confidence: '높음', shared: [] }], meta, texts)
    const got = loadAiLinks(db, sid)!
    expect(got.links).toHaveLength(1)
    expect(got.links[0].kind).toBe('주제심화')
  })
})
