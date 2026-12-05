import { describe, expect, it } from 'vitest'
// @ts-expect-error — .mjs 스크립트(형식 선언 없음)
import { makeVirtualPdf } from '../scripts/make-virtual-pdf.mjs'
import { parseConsultPdf, readPdfItems, termForGrade } from '../src/import/consultPdf'
import seed from '../sample-data/virtual-students.json'
import type { SeedStudent } from '../src/main/db'

const students = (seed as { students: SeedStudent[] }).students

describe('컨설팅 PDF 가져오기(가상 PDF)', () => {
  it('성적표·영역별 문장·역량 점수를 읽는다', async () => {
    const s = students.find((x) => x.alias === '학생A')!
    const pdf: Buffer = await makeVirtualPdf(s)
    const d = parseConsultPdf('가상.pdf', await readPdfItems(new Uint8Array(pdf)))
    expect(d.grades).toHaveLength(s.grades.length)
    expect(d.grades[0]).toMatchObject({ termIndex: 1, subject: s.grades[0].subject, rank: s.grades[0].rank })
    expect(d.records).toHaveLength(s.records.length)
    const first = s.records[0]
    // 모든 기록 문장이 원문 그대로(줄 이음 포함) 돌아온다
    for (const r of s.records) expect(d.records.some((x) => x.text === r.text && x.area === r.area)).toBe(true)
    void first
    expect(d.records.every((r) => !r.text.includes('AI 분석'))).toBe(true) // 설명 문단은 버림
    expect(d.original).toMatchObject({ academic: s.original!.academic, career: s.original!.career, community: s.original!.community })
    expect(d.maskedName).toBe('가**') // check-data: 허용 (지어낸 시험값)
    expect(d.schoolName).toBe('가상' + '고등학교')
    expect(d.curriculum).toBe('2015')
  })

  it('두 줄 교과 이름을 합친다', async () => {
    const s = students.find((x) => x.alias === '학생C')!
    const d = parseConsultPdf('c.pdf', await readPdfItems(new Uint8Array(await makeVirtualPdf(s))))
    expect(d.grades.find((g) => g.subject === '정보')?.subjectGroup).toBe('기술・가정/제2외국어/한문/교양')
  })

  it('학년만 있는 기록의 학기는 성적이 있는 마지막 학기', () => {
    expect(termForGrade(1, 6)).toBe(2)
    expect(termForGrade(3, 5)).toBe(5)
    expect(termForGrade(3, 6)).toBe(6)
  })

  it('양식이 아닌 PDF 는 경고와 함께 빈 초안', () => {
    const d = parseConsultPdf('x.pdf', [[{ str: '아무 글', x: 100, y: 500, fontSize: 10 }]])
    expect(d.grades).toHaveLength(0)
    expect(d.warnings.join(' ')).toContain('쪽 제목')
  })
})

import { parseGradeCsv, splitPasted } from '../src/core/csv'
import { openDb, saveStudentData, loadStudentData, nextAlias, insertStudent } from '../src/main/db'

describe('CSV·붙여넣기·저장', () => {
  it('나이스 꼴 성적 CSV 를 읽는다(따옴표 안 쉼표, 빈 등급)', () => {
    const csv = '학년,학기,교과,과목,단위수,원점수,석차등급\n1,1,국어,국어,4,88,2\n1,2,"기술・가정/제2외국어/한문/교양",정보,2,90,\n3,1,과학,물리학Ⅱ,3,70,11'
    const r = parseGradeCsv(csv)
    expect(r.grades).toHaveLength(2)
    expect(r.grades[1]).toMatchObject({ termIndex: 2, subjectGroup: '기술・가정/제2외국어/한문/교양', rank: null })
    expect(r.errors[0]).toContain('석차등급')
  })

  it('붙여넣은 세특을 빈 줄로 나누고 과목을 떼어 낸다', () => {
    const r = splitPasted('국어: 시를 읽고\n발표함.\n\n[수학] : 함수를 탐구함.', '교과세특', 3)
    expect(r).toEqual([
      { termIndex: 3, area: '교과세특', subject: '국어', text: '시를 읽고 발표함.' },
      { termIndex: 3, area: '교과세특', subject: '수학', text: '함수를 탐구함.' }
    ])
  })

  it('저장할 때 기존 기록 id 를 지키고 빠진 기록만 지운다', () => {
    const db = openDb(':memory:')
    const id = insertStudent(db, (seed as { students: SeedStudent[] }).students[0], false)
    const d = loadStudentData(db, id)!
    const keepId = d.records[0].id
    d.records = [d.records[0], { termIndex: 2, area: '진로', subject: null, text: '새 기록', sourceRef: null }]
    saveStudentData(db, id, d)
    const after = loadStudentData(db, id)!
    expect(after.records).toHaveLength(2)
    expect(after.records[0].id).toBe(keepId)
    expect(nextAlias(db)).toBe('학생 1')
    expect(() => saveStudentData(db, id, { ...after, grades: [{ termIndex: 1, subject: '국어', subjectGroup: '국어', credits: 4, rank: 12 }] })).toThrow('1~9')
  })
})
