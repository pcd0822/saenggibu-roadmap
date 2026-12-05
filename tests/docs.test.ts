import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import seed from '../sample-data/virtual-students.json'
import type { SeedStudent } from '../src/main/db'
import { openDb, insertStudent, getStudent } from '../src/main/db'
import { analyzeStory } from '../src/core/storyline'
import { suggestItems } from '../src/core/competency'
import { suggestInquiries } from '../src/core/inquiry'
import { buildCounselCard, buildGuidebook, buildWorksheet, counselQuestions, type DocInput } from '../src/core/docModel'
import { renderDocHtml } from '../src/core/docHtml'
import { mergeTemplates, DEFAULT_TEMPLATES } from '../src/shared/templates'
import { docToPptx } from '../src/main/pptx'
import { deleteLog, listLogs, saveLog } from '../src/main/counsel'
import type { CutoffRow } from '../src/core/position'

const students = (seed as { students: SeedStudent[] }).students
const db = openDb(':memory:')
const ids = students.map((s) => insertStudent(db, s, true))

function inputFor(alias: string, asOf: number, cutoffs: CutoffRow[] = []): DocInput {
  const d = getStudent(db, ids[students.findIndex((s) => s.alias === alias)], asOf)!
  const recs = d.records.filter((r) => r.termIndex <= asOf)
  const story = analyzeStory(recs, d.student.hopeCareer)
  return {
    alias: d.student.alias,
    hopeCareer: d.student.hopeCareer,
    asOf,
    records: recs,
    grades: d.grades,
    courses: d.courses,
    views: suggestItems(d.records, d.grades, d.courses, d.student.hopeCareer, asOf).map((v) => ({ comp: v.comp, item: v.item, final: v.level, reason: v.reason, by: '규칙' })),
    links: story.links,
    linkSource: '규칙',
    isolated: story.metrics.isolated,
    roadmap: [{ termIndex: asOf + 1, area: '진로', title: '탐구 보고서 쓰기', status: '예정', competency: null }],
    ideas: suggestInquiries(d.records, d.courses, d.student.hopeCareer, asOf),
    cutoffs,
    logs: [{ date: '2026-04-01', agreements: null, tasks: '- 관련 도서 한 권 고르기\n- 동아리 계획 세우기', nextDate: '2026-05-01' }],
    templates: mergeTemplates(null)
  }
}

const cut = (p: Partial<CutoffRow>): CutoffRow => ({ id: 1, year: 2026, university: '가나대학교', department: '소프트웨어학부', track: '종합', quota: 10, cut50: 2.0, cut70: 2.3, verified: true, source: null, ...p })

describe('상담 카드', () => {
  it('강점·보완·질문·권장 활동·위치 다섯 칸, 확인한 입결만', () => {
    const c = buildCounselCard(inputFor('학생C', 4, [cut({}), cut({ id: 2, department: '컴퓨터공학과', verified: false })]))
    expect(c.sections.map((s) => s.heading)).toEqual(['강점', '보완할 점', '핵심 질문', '권장 활동', '전형별 위치'])
    const pos = c.sections[4].blocks.find((b) => b.t === 'table')
    expect(pos && pos.t === 'table' && pos.rows).toHaveLength(1)
    expect(c.sections[3].blocks[0]).toMatchObject({ t: 'ol' })
  })
  it('핵심 질문은 다섯 개 이하이고 질문 형태(묻습니다·정합니다)다', () => {
    const qs = counselQuestions(inputFor('학생D', 4))
    expect(qs.length).toBeGreaterThan(2)
    expect(qs.length).toBeLessThanOrEqual(5)
    for (const q of qs) expect(q).toMatch(/(묻습니다|정합니다|봅니다|물어봅니다)\.$/)
  })
})

describe('가이드북·학습지', () => {
  it('학생용 가이드북은 기본으로 입결과 원문을 넣지 않는다', () => {
    const inp = inputFor('학생E', 4, [cut({ department: '환경공학과' })])
    const g = buildGuidebook(inp, { showAdmission: false, showQuotes: false })
    expect(g.sections.some((s) => s.heading === '전형별 위치')).toBe(false)
    const html = renderDocHtml(g)
    for (const r of inp.records) expect(html.includes(r.text)).toBe(false)
    expect(html).toContain('입결·전형 위치는 이 판에서 뺐습니다')
    const g2 = buildGuidebook(inp, { showAdmission: true, showQuotes: true })
    expect(g2.sections.some((s) => s.heading === '전형별 위치')).toBe(true)
    expect(inp.records.some((r) => renderDocHtml(g2).includes(r.text))).toBe(true)
  })
  it('체크리스트에 최근 상담의 할 일이 들어간다', () => {
    const g = buildGuidebook(inputFor('학생A', 4), { showAdmission: false, showQuotes: false })
    const ch = g.sections.find((s) => s.heading === '상담 후 실천 체크리스트')!
    expect(ch.blocks.find((b) => b.t === 'check')).toMatchObject({ items: expect.arrayContaining(['관련 도서 한 권 고르기']) })
  })
  it('학습지는 학생이 채울 빈칸만 주고, 고친 질문 틀을 쓴다', () => {
    const inp = { ...inputFor('학생C', 4), templates: mergeTemplates({ worksheetQuestions: ['가장 재미있던 수업은?'] }) }
    const w = buildWorksheet(inp)
    expect(w.sections.at(-1)!.blocks).toEqual([{ t: 'lines', label: '가장 재미있던 수업은?', n: 2 }])
    expect(w.sections.flatMap((s) => s.blocks).filter((b) => b.t === 'lines').length).toBeGreaterThan(3)
  })
  it('틀 합치기: 새로 생긴 장의 머리말은 기본값으로 채운다', () => {
    const t = mergeTemplates({ chapterNotes: { '역량 진단': '바꾼 문구' } })
    expect(t.chapterNotes['역량 진단']).toBe('바꾼 문구')
    expect(t.chapterNotes['학기별 로드맵']).toBe(DEFAULT_TEMPLATES.chapterNotes['학기별 로드맵'])
  })
  it('HTML 은 글을 이스케이프한다', () => {
    const inp = { ...inputFor('학생C', 4), alias: '<script>x</script>' }
    expect(renderDocHtml(buildCounselCard(inp))).not.toContain('<script>x')
  })
  it('PPTX 를 만들고, 넘치는 장은 이어서 장으로 나눈다', async () => {
    const g = buildGuidebook(inputFor('학생E', 4), { showAdmission: false, showQuotes: true })
    const buf = await docToPptx(g)
    const zip = await JSZip.loadAsync(buf)
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    expect(slides.length).toBeGreaterThanOrEqual(g.sections.length + 1)
    const all = (await Promise.all(slides.map((f) => zip.file(f)!.async('string')))).join('')
    expect(all).toContain('학기별 로드맵')
  })
})

describe('상담 일지', () => {
  it('저장·고치기·지우기와 날짜 검사', () => {
    const sid = ids[0]
    const id = saveLog(db, sid, { date: '2026-04-01', attendees: '담임, 학생', discussion: '진로 이야기', agreements: null, tasks: '책 고르기', nextDate: '2026-05-01', roadmapItemIds: [3] })
    saveLog(db, sid, { id, date: '2026-04-02', attendees: null, discussion: '고침', agreements: '합의', tasks: null, nextDate: null, roadmapItemIds: [] })
    expect(listLogs(db, sid)).toEqual([expect.objectContaining({ id, date: '2026-04-02', discussion: '고침', nextDate: null, roadmapItemIds: [] })])
    expect(() => saveLog(db, sid, { date: '2026-04-02', attendees: null, discussion: null, agreements: null, tasks: null, nextDate: '2026-03-01', roadmapItemIds: [] })).toThrow('앞섭니다')
    expect(() => saveLog(db, sid, { date: '', attendees: null, discussion: null, agreements: null, tasks: null, nextDate: null, roadmapItemIds: [] })).toThrow('날짜')
    deleteLog(db, sid, id)
    expect(listLogs(db, sid)).toHaveLength(0)
  })
})
