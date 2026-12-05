// 학생 자료 확인·편집 화면. PDF 가져오기 결과 확인, 직접 입력, 기존 학생 고치기를 한 화면에서 한다.
// 가져온 내용은 '확인 전 초안'이다. 교사가 [저장]을 눌러야 DB 에 들어간다.
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { ALL_TERMS, AREAS, termLabel, type Area, type Curriculum } from '@shared/types'
import { splitPasted } from '@core/csv'
import type { StudentData, EditableRecord, EditableGrade, EditableCourse } from '../../../main/db'

type Tab = 'basic' | 'records' | 'grades' | 'courses'
type Rec = EditableRecord & { key: string; competencies?: string[]; gradeOnly?: boolean }
type Grade = EditableGrade & { key: string }
type Course = EditableCourse & { key: string }

let seq = 0
const k = (): string => `k${++seq}`
const EMPTY_ORIG = { academic: null, career: null, community: null, type: null, sourceRef: null }

export function StudentEditor(): React.JSX.Element {
  const { editor, closeEditor, notify } = useApp()
  const [tab, setTab] = useState<Tab>('basic')
  const [loaded, setLoaded] = useState(false)
  const [basic, setBasic] = useState<StudentData['basic']>({ alias: '', hopeCareer: '', curriculum: '2015', original: null })
  const [records, setRecords] = useState<Rec[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [addSchool, setAddSchool] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!editor) return
    if (editor.kind === 'import') {
      const d = editor.draft
      setBasic({ alias: d.alias, hopeCareer: '', curriculum: d.curriculum, original: d.original, profileType: null })
      setRecords(d.records.map((r) => ({ key: k(), termIndex: r.termIndex, area: r.area, subject: r.subject, text: r.text, sourceRef: r.sourceRef, competencies: r.competencies, gradeOnly: r.gradeOnly })))
      setGrades(d.grades.map((g) => ({ key: k(), ...g })))
      const seen = new Set<string>()
      setCourses(
        d.grades
          .filter((g) => !seen.has(g.subject + g.termIndex) && seen.add(g.subject + g.termIndex))
          .map((g) => ({ key: k(), subject: g.subject, termIndex: g.termIndex, status: '이수' as const }))
      )
      setLoaded(true)
    } else if (editor.kind === 'new') {
      setBasic({ alias: editor.alias, hopeCareer: '', curriculum: '2022', original: null, profileType: null })
      setLoaded(true)
    } else {
      void window.api.loadStudent(editor.id).then((d) => {
        if (!d) return
        setBasic(d.basic)
        setRecords(d.records.map((r) => ({ ...r, key: k() })))
        setGrades(d.grades.map((g) => ({ ...g, key: k() })))
        setCourses(d.courses.map((c) => ({ ...c, key: k() })))
        setLoaded(true)
      })
    }
  }, [editor])

  const subjects = useMemo(() => [...new Set([...grades.map((g) => g.subject), ...courses.map((c) => c.subject)].filter(Boolean))].sort(), [grades, courses])
  const todo = useMemo(() => {
    const t: string[] = []
    if (!basic.hopeCareer.trim()) t.push('희망 진로')
    const noSubj = records.filter((r) => r.area === '교과세특' && !r.subject?.trim()).length
    if (noSubj) t.push(`세특 과목 ${noSubj}건`)
    return t
  }, [basic, records])

  if (!editor) return <></>
  const isImport = editor.kind === 'import'
  const draft = isImport ? editor.draft : null
  const title = isImport ? 'PDF 가져오기 확인' : editor.kind === 'new' ? '학생 직접 입력' : `${basic.alias} 자료 고치기`

  const save = async (): Promise<void> => {
    setError(null)
    if (!basic.hopeCareer.trim()) {
      setTab('basic')
      return setError('희망 진로를 넣어 주세요. 진로 연결 분석의 기준입니다.')
    }
    const data: StudentData = {
      basic,
      records: records.map(({ id, termIndex, area, subject, text, sourceRef }) => ({ id, termIndex, area, subject, text, sourceRef })),
      grades: grades.map(({ key: _k, ...g }) => g),
      courses: courses.map(({ key: _k, ...c }) => c)
    }
    setSaving(true)
    try {
      let id: number
      if (editor.kind === 'import') id = await window.api.saveImport(data, { maskedName: draft!.maskedName, schoolName: draft!.schoolName, addSchool })
      else if (editor.kind === 'new') id = await window.api.newStudent(data)
      else id = await window.api.saveStudent(editor.id, data)
      notify('저장했습니다.')
      await closeEditor(id)
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (): Promise<void> => {
    if (editor.kind !== 'edit') return
    if (!window.confirm(`${basic.alias}의 모든 기록·성적·분석·상담 기록을 지웁니다. 되돌릴 수 없습니다.`)) return
    await window.api.deleteStudent(editor.id)
    notify('지웠습니다.')
    await closeEditor()
  }

  return (
    <section className="editor">
      <header className="editor-head">
        <div>
          <h1>{title}</h1>
          {draft && (
            <p className="muted">
              {draft.fileName} · {draft.pageCount}쪽 · 기록 {draft.records.length}건, 성적 {draft.grades.length}건을 읽었습니다. 저장 전까지 아무것도 들어가지 않습니다.
            </p>
          )}
        </div>
        <div className="row">
          {editor.kind === 'edit' && (
            <button className="btn danger-ghost" onClick={() => void remove()}>
              학생 지우기
            </button>
          )}
          <button className="btn ghost" onClick={() => void closeEditor()}>
            취소
          </button>
          <button className="btn primary" disabled={!loaded || saving} onClick={() => void save()}>
            {saving ? '저장 중' : '저장'}
          </button>
        </div>
      </header>

      {error && <p className="alert">{error}</p>}
      {draft && draft.warnings.length > 0 && (
        <ul className="notes">
          {draft.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="tabs" role="tablist">
        {(
          [
            ['basic', '기본 정보'],
            ['records', `기록 ${records.length}`],
            ['grades', `성적 ${grades.length}`],
            ['courses', `이수 과목 ${courses.length}`]
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={'tab' + (tab === t ? ' current' : '')} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
        {todo.length > 0 && <span className="todo">확인 필요: {todo.join(', ')}</span>}
      </div>

      {tab === 'basic' && <BasicTab basic={basic} setBasic={setBasic} draft={draft} addSchool={addSchool} setAddSchool={setAddSchool} />}
      {tab === 'records' && <RecordsTab records={records} setRecords={setRecords} subjects={subjects} />}
      {tab === 'grades' && <GradesTab grades={grades} setGrades={setGrades} />}
      {tab === 'courses' && <CoursesTab courses={courses} setCourses={setCourses} grades={grades} />}
    </section>
  )
}

function BasicTab(p: {
  basic: StudentData['basic']
  setBasic: (b: StudentData['basic']) => void
  draft: { maskedName: string | null; schoolName: string | null } | null
  addSchool: boolean
  setAddSchool: (v: boolean) => void
}): React.JSX.Element {
  const { basic, setBasic, draft } = p
  const o = basic.original ?? EMPTY_ORIG
  const setO = (patch: Partial<typeof o>): void => setBasic({ ...basic, original: { ...o, ...patch } })
  const n = (v: string): number | null => (v.trim() === '' ? null : Number(v))
  return (
    <div className="form-grid">
      <label>
        <span>가명</span>
        <input value={basic.alias} onChange={(e) => setBasic({ ...basic, alias: e.target.value })} />
        <small>화면·파일·AI 전송에는 가명만 씁니다.</small>
      </label>
      <label>
        <span>희망 진로 (필수)</span>
        <input value={basic.hopeCareer} placeholder="예: 소프트웨어 개발자" onChange={(e) => setBasic({ ...basic, hopeCareer: e.target.value })} autoFocus={!basic.hopeCareer} />
        <small>리포트에는 희망 진로 칸이 없어 직접 넣어야 합니다.</small>
      </label>
      <label>
        <span>교육과정</span>
        <select value={basic.curriculum} onChange={(e) => setBasic({ ...basic, curriculum: e.target.value as Curriculum })}>
          <option value="2015">2015 개정</option>
          <option value="2022">2022 개정</option>
        </select>
      </label>
      {draft && (
        <fieldset className="privacy">
          <legend>개인 정보</legend>
          <p>
            리포트의 이름 표기({draft.maskedName ?? '찾지 못함'})는 암호화해 이 컴퓨터에만 저장하고, AI 에 보내기 전 가명으로 바꿉니다.
          </p>
          {draft.schoolName && (
            <label className="check">
              <input type="checkbox" checked={p.addSchool} onChange={(e) => p.setAddSchool(e.target.checked)} />
              학교 이름({draft.schoolName})을 가명 처리 단어에 더하기
            </label>
          )}
        </fieldset>
      )}
      <fieldset className="orig">
        <legend>원본 진단 (리포트 값, 역량마다 100점 만점)</legend>
        <div className="row">
          {(
            [
              ['academic', '학업'],
              ['career', '진로'],
              ['community', '공동체']
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="small">
              <span>{label}</span>
              <input type="number" min={0} max={100} step={0.01} value={o[key] ?? ''} onChange={(e) => setO({ [key]: n(e.target.value) })} />
            </label>
          ))}
          <label className="small wide">
            <span>출처</span>
            <input value={o.sourceRef ?? ''} onChange={(e) => setO({ sourceRef: e.target.value || null })} />
          </label>
        </div>
      </fieldset>
    </div>
  )
}

function TermSelect({ value, onChange }: { value: number; onChange: (v: number) => void }): React.JSX.Element {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label="학기">
      {ALL_TERMS.map((t) => (
        <option key={t} value={t}>
          {termLabel(t)}
        </option>
      ))}
    </select>
  )
}

function RecordsTab({ records, setRecords, subjects }: { records: Rec[]; setRecords: (r: Rec[]) => void; subjects: string[] }): React.JSX.Element {
  const [filter, setFilter] = useState<Area | ''>('')
  const [paste, setPaste] = useState<{ open: boolean; area: Area; term: number; text: string }>({ open: false, area: '교과세특', term: 1, text: '' })
  const upd = (key: string, patch: Partial<Rec>): void => setRecords(records.map((r) => (r.key === key ? { ...r, ...patch, gradeOnly: patch.termIndex ? false : r.gradeOnly } : r)))
  const shown = records.filter((r) => !filter || r.area === filter).sort((a, b) => a.termIndex - b.termIndex || AREAS.indexOf(a.area) - AREAS.indexOf(b.area))
  const addPasted = (): void => {
    const items = splitPasted(paste.text, paste.area, paste.term)
    setRecords([...records, ...items.map((i) => ({ ...i, key: k(), sourceRef: '직접 붙여넣기' }))])
    setPaste({ ...paste, open: false, text: '' })
  }
  return (
    <div className="edit-pane">
      <div className="row toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value as Area | '')} aria-label="영역 거르기">
          <option value="">모든 영역</option>
          {AREAS.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <span className="spacer" />
        <button className="btn ghost" onClick={() => setPaste({ ...paste, open: !paste.open })}>
          붙여넣기로 여러 건
        </button>
        <button className="btn" onClick={() => setRecords([...records, { key: k(), termIndex: 1, area: filter || '교과세특', subject: null, text: '', sourceRef: '직접 입력' }])}>
          기록 한 건 더하기
        </button>
      </div>
      {paste.open && (
        <div className="paste-box">
          <div className="row">
            <select value={paste.area} onChange={(e) => setPaste({ ...paste, area: e.target.value as Area })} aria-label="영역">
              {AREAS.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <TermSelect value={paste.term} onChange={(term) => setPaste({ ...paste, term })} />
            <small className="muted">빈 줄로 기록을 나눕니다. 세특은 "과목: 내용" 꼴이면 과목을 알아서 뗍니다.</small>
          </div>
          <textarea rows={6} value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} placeholder={'국어: 시의 화자를 바꾸어 다시 쓰는 활동에서 …\n\n수학: 함수의 그래프를 …'} />
          <div className="row">
            <span className="spacer" />
            <button className="btn primary" disabled={!paste.text.trim()} onClick={addPasted}>
              {splitPasted(paste.text, paste.area, paste.term).length}건 더하기
            </button>
          </div>
        </div>
      )}
      <datalist id="subject-list">
        {subjects.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <table className="edit-table records-table">
        <thead>
          <tr>
            <th>학기</th>
            <th>영역</th>
            <th>과목</th>
            <th>내용</th>
            <th>출처</th>
            <th aria-label="지우기" />
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.key}>
              <td>
                <TermSelect value={r.termIndex} onChange={(termIndex) => upd(r.key, { termIndex })} />
                {r.gradeOnly && <span className="flag">학기 확인</span>}
              </td>
              <td>
                <select value={r.area} onChange={(e) => upd(r.key, { area: e.target.value as Area })} aria-label="영역">
                  {AREAS.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </td>
              <td>
                {r.area === '교과세특' ? (
                  <>
                    <input list="subject-list" value={r.subject ?? ''} onChange={(e) => upd(r.key, { subject: e.target.value })} aria-label="과목" placeholder="과목" />
                    {!r.subject?.trim() && <span className="flag">과목 선택</span>}
                  </>
                ) : (
                  <span className="muted">해당 없음</span>
                )}
              </td>
              <td>
                <textarea rows={3} value={r.text} onChange={(e) => upd(r.key, { text: e.target.value })} aria-label="기록 내용" />
                {r.competencies && r.competencies.length > 0 && <span className="muted small-note">리포트 역량 표시: {r.competencies.join(', ')}</span>}
              </td>
              <td className="muted src">{r.sourceRef}</td>
              <td>
                <button className="icon-btn" title="이 기록 지우기" aria-label="이 기록 지우기" onClick={() => setRecords(records.filter((x) => x.key !== r.key))}>
                  ×
                </button>
              </td>
            </tr>
          ))}
          {shown.length === 0 && (
            <tr>
              <td colSpan={6} className="muted empty-cell">
                기록이 없습니다.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function GradesTab({ grades, setGrades }: { grades: Grade[]; setGrades: (g: Grade[]) => void }): React.JSX.Element {
  const [paste, setPaste] = useState<{ open: boolean; text: string; errors: string[] }>({ open: false, text: '', errors: [] })
  const upd = (key: string, patch: Partial<Grade>): void => setGrades(grades.map((g) => (g.key === key ? { ...g, ...patch } : g)))
  const add = (list: EditableGrade[], errors: string[]): void => {
    setGrades([...grades, ...list.map((g) => ({ ...g, key: k() }))])
    setPaste({ open: errors.length > 0, text: '', errors })
  }
  const n = (v: string): number | null => (v.trim() === '' ? null : Number(v))
  const sorted = [...grades].sort((a, b) => a.termIndex - b.termIndex)
  return (
    <div className="edit-pane">
      <div className="row toolbar">
        <span className="muted">석차등급이 없는 과목(진로선택 등)은 등급을 비워 둡니다. 평균 등급 계산에서 빠집니다.</span>
        <span className="spacer" />
        <button className="btn ghost" onClick={() => setPaste({ ...paste, open: !paste.open })}>
          표 붙여넣기
        </button>
        <button
          className="btn ghost"
          onClick={async () => {
            const r = await window.api.pickGradeCsv()
            if (r) add(r.grades, r.errors)
          }}
        >
          CSV 파일
        </button>
        <button className="btn" onClick={() => setGrades([...grades, { key: k(), termIndex: 1, subject: '', subjectGroup: '', credits: 0, rank: null }])}>
          성적 한 줄 더하기
        </button>
      </div>
      {paste.errors.length > 0 && (
        <ul className="notes">
          {paste.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {paste.open && (
        <div className="paste-box">
          <small className="muted">엑셀이나 나이스 화면에서 머리 줄(학년, 학기, 교과, 과목, 단위수, 석차등급 …)까지 함께 복사해 붙여 넣으세요.</small>
          <textarea rows={6} value={paste.text} onChange={(e) => setPaste({ ...paste, text: e.target.value })} />
          <div className="row">
            <span className="spacer" />
            <button
              className="btn primary"
              disabled={!paste.text.trim()}
              onClick={async () => {
                const r = await window.api.parseGradeText(paste.text)
                add(r.grades, r.errors)
              }}
            >
              읽어서 더하기
            </button>
          </div>
        </div>
      )}
      <table className="edit-table grades-table">
        <thead>
          <tr>
            <th>학기</th>
            <th>교과</th>
            <th>과목</th>
            <th className="num">단위·학점</th>
            <th className="num">석차등급</th>
            <th>성취도</th>
            <th aria-label="지우기" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((g) => (
            <tr key={g.key}>
              <td>
                <TermSelect value={g.termIndex} onChange={(termIndex) => upd(g.key, { termIndex })} />
              </td>
              <td>
                <input value={g.subjectGroup} onChange={(e) => upd(g.key, { subjectGroup: e.target.value })} aria-label="교과" />
              </td>
              <td>
                <input value={g.subject} onChange={(e) => upd(g.key, { subject: e.target.value })} aria-label="과목" />
              </td>
              <td className="num">
                <input type="number" min={0} max={10} value={g.credits || ''} onChange={(e) => upd(g.key, { credits: Number(e.target.value) || 0 })} aria-label="단위수" />
              </td>
              <td className="num">
                <input type="number" min={1} max={9} value={g.rank ?? ''} onChange={(e) => upd(g.key, { rank: n(e.target.value) })} aria-label="석차등급" />
              </td>
              <td>
                <input value={g.achievement ?? ''} onChange={(e) => upd(g.key, { achievement: e.target.value || null })} aria-label="성취도" />
              </td>
              <td>
                <button className="icon-btn" title="이 줄 지우기" aria-label="이 줄 지우기" onClick={() => setGrades(grades.filter((x) => x.key !== g.key))}>
                  ×
                </button>
              </td>
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={7} className="muted empty-cell">
                성적이 없습니다.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function CoursesTab({ courses, setCourses, grades }: { courses: Course[]; setCourses: (c: Course[]) => void; grades: Grade[] }): React.JSX.Element {
  const upd = (key: string, patch: Partial<Course>): void => setCourses(courses.map((c) => (c.key === key ? { ...c, ...patch } : c)))
  const fromGrades = (): void => {
    const have = new Set(courses.map((c) => c.subject + '@' + c.termIndex))
    const add = grades.filter((g) => g.subject && !have.has(g.subject + '@' + g.termIndex) && have.add(g.subject + '@' + g.termIndex))
    setCourses([...courses, ...add.map((g) => ({ key: k(), subject: g.subject, termIndex: g.termIndex, status: '이수' as const }))])
  }
  const sorted = [...courses].sort((a, b) => a.termIndex - b.termIndex || a.subject.localeCompare(b.subject))
  return (
    <div className="edit-pane">
      <div className="row toolbar">
        <span className="muted">이수 예정 과목은 로드맵·권장 과목 점검에 쓰입니다.</span>
        <span className="spacer" />
        <button className="btn ghost" onClick={fromGrades}>
          성적에서 채우기
        </button>
        <button className="btn" onClick={() => setCourses([...courses, { key: k(), subject: '', termIndex: 6, status: '이수예정' }])}>
          과목 더하기
        </button>
      </div>
      <table className="edit-table courses-table">
        <thead>
          <tr>
            <th>학기</th>
            <th>과목</th>
            <th>상태</th>
            <th aria-label="지우기" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((c) => (
            <tr key={c.key}>
              <td>
                <TermSelect value={c.termIndex} onChange={(termIndex) => upd(c.key, { termIndex })} />
              </td>
              <td>
                <input value={c.subject} onChange={(e) => upd(c.key, { subject: e.target.value })} aria-label="과목" />
              </td>
              <td>
                <select value={c.status} onChange={(e) => upd(c.key, { status: e.target.value as Course['status'] })} aria-label="상태">
                  <option>이수</option>
                  <option>이수예정</option>
                </select>
              </td>
              <td>
                <button className="icon-btn" title="이 과목 지우기" aria-label="이 과목 지우기" onClick={() => setCourses(courses.filter((x) => x.key !== c.key))}>
                  ×
                </button>
              </td>
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={4} className="muted empty-cell">
                이수 과목이 없습니다.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
