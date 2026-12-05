// 과목·성적 맞춤 설계 한 장: ① 희망 진로 관련 과목 점검 ② 탐구활동 아이디어(세 단계 틀, 기재요령 확인) ③ 전형별 위치.
// 아이디어는 활동 방향일 뿐 생기부 문장이 아니다. 기재 가능 여부와 입결은 자료 폴더 근거로만 보여 주고, 없으면 '확인 필요'.
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../store'
import { termLabel, type SearchHit } from '@shared/types'
import { careerWords } from '@core/careerWords'
import { suggestInquiries, type InquiryIdea } from '@core/inquiry'
import { overallAverage } from '@core/summary'
import { calcPosition, BAND_RULE, type CutoffRow, type Band } from '@core/position'

const BASIS: { key: string; label: string; groups?: string[] }[] = [
  { key: 'all', label: '전교과' },
  { key: 'kems', label: '국영수사과', groups: ['국어', '영어', '수학', '사회', '과학'] },
  { key: 'kemsc', label: '국영수과', groups: ['국어', '영어', '수학', '과학'] },
  { key: 'kemso', label: '국영수사', groups: ['국어', '영어', '수학', '사회'] }
]

export function Design(): React.JSX.Element | null {
  const { detail, asOf, showEvidence, notify, setView, setAnalyzeTab } = useApp()
  const [rules, setRules] = useState<{ noDocs: boolean; hits: (SearchHit & { word: string })[] } | null>(null)
  const [cutoffs, setCutoffs] = useState<CutoffRow[]>([])
  const [basis, setBasis] = useState('all')
  const [kw, setKw] = useState('')

  const cw = useMemo(() => careerWords(detail?.student.hopeCareer ?? ''), [detail])
  const ideas = useMemo(() => (detail ? suggestInquiries(detail.records, detail.courses, detail.student.hopeCareer, asOf) : []), [detail, asOf])

  useEffect(() => {
    const words = [...new Set(ideas.flatMap((i) => i.checkWords))]
    void window.api.checkRules(words).then(setRules)
  }, [ideas])
  useEffect(() => {
    void window.api.listCutoffs({}).then(setCutoffs)
  }, [detail])
  useEffect(() => setKw(cw.depts.join(' ')), [cw])

  if (!detail) return null
  const { student, courses, records } = detail
  const groups = BASIS.find((b) => b.key === basis)?.groups
  const avg = overallAverage(detail.grades, asOf, groups)
  const words = kw.split(/\s+/).filter(Boolean)
  const matched = cutoffs.filter((c) => !words.length || words.some((w) => c.department.includes(w) || c.university.includes(w)))
  const positions = matched.map((c) => ({ c, p: calcPosition(avg, c) })).sort((a, b) => order(a.p.band) - order(b.p.band) || (a.c.cut70 ?? 9) - (b.c.cut70 ?? 9))
  const unverified = matched.filter((c) => !c.verified).length

  const subjectState = (s: string): { label: string; cls: string } => {
    const c = courses.find((x) => x.subject.replace(/\s/g, '') === s.replace(/\s/g, ''))
    if (!c) return { label: '계획 없음', cls: 'none' }
    return c.status === '이수' ? { label: `이수 ${termLabel(c.termIndex)}`, cls: 'done' } : { label: `예정 ${termLabel(c.termIndex)}`, cls: 'plan' }
  }

  const addToRoadmap = async (i: InquiryIdea): Promise<void> => {
    try {
      await window.api.addRoadmap(student.id, {
        termIndex: i.termIndex,
        area: '교과세특',
        title: i.topic,
        basis: i.steps.join(' / '),
        linkedRecordIds: i.start ? [i.start.recordId] : [],
        competency: i.target === '진로' ? '전공에 대한 관심과 이해' : '탐구력',
        status: '예정'
      })
      notify('로드맵에 담았습니다.')
    } catch (e) {
      notify(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    }
  }

  return (
    <div className="design">
      <section className="block">
        <h2 className="block-title">희망 진로 관련 과목</h2>
        {cw.subjects.length ? (
          <ul className="subject-check">
            {cw.subjects.map((s) => {
              const st = subjectState(s)
              return (
                <li key={s} className={st.cls}>
                  <span className="subj">{s}</span>
                  <span className="state">{st.label}</span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="muted">'{student.hopeCareer}' 진로의 관련 과목 사전이 없습니다. 대학 모집요강의 권장 과목을 자료 폴더에서 찾아 확인하세요(확인 필요).</p>
        )}
        <p className="note">관련 과목은 찾기 단서입니다. 대학별 권장 과목은 모집요강 원문으로 확인하세요.</p>
      </section>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">탐구활동 아이디어</h2>
          <span className="tag-plain">활동 방향 메모 · 생기부 문장 아님</span>
        </div>
        {rules?.noDocs && <p className="notes single">자료 폴더에 '기재요령' 자료가 없어 아래 활동의 기재 가능 여부는 확인 필요입니다. 기재요령 자료를 넣으면 관련 대목을 함께 보여 줍니다.</p>}
        {ideas.length ? (
          <ol className="ideas">
            {ideas.map((i) => {
              const hits = rules?.hits.filter((h) => i.checkWords.includes(h.word)) ?? []
              return (
                <li key={i.id} className="idea">
                  <div className="idea-head">
                    <h3>{i.topic}</h3>
                    <span className="muted">
                      {termLabel(i.termIndex)} · {i.course} · {i.target}역량
                    </span>
                  </div>
                  <ol className="idea-steps">
                    <li>
                      <b>출발점</b> {i.steps[0]}{' '}
                      {i.start && (
                        <button className="link-btn small" onClick={() => { const r = records.find((x) => x.id === i.start!.recordId); if (r) showEvidence({ kind: 'record', title: i.start!.label, body: r.text, source: r.sourceRef }) }}>
                          근거 기록
                        </button>
                      )}
                    </li>
                    <li>
                      <b>탐구</b> {i.steps[1]}
                    </li>
                    <li>
                      <b>잇기</b> {i.steps[2]}
                    </li>
                  </ol>
                  <div className="idea-foot">
                    {rules && !rules.noDocs && (
                      <span className="rule-hits">
                        기재요령:{' '}
                        {hits.length
                          ? hits.map((h) => (
                              <button key={h.chunkId} className="link-btn small" onClick={async () => { const c = await window.api.readChunk(h.chunkId); if (c) showEvidence({ kind: 'doc', title: `기재요령 '${h.word}'`, body: c.body, source: c.relPath + (c.page ? ' ' + c.page : '') }) }}>
                                '{h.word}' 대목
                              </button>
                            ))
                          : <span className="muted">관련 대목을 찾지 못함(확인 필요)</span>}
                      </span>
                    )}
                    <span className="spacer" />
                    <button className="btn" onClick={() => void addToRoadmap(i)}>
                      로드맵에 담기
                    </button>
                  </div>
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="muted">앞으로 들을 과목이 없어 아이디어를 만들지 못했습니다. '학생 자료 고치기'에서 이수 예정 과목을 넣어 주세요.</p>
        )}
      </section>

      <section className="block">
        <div className="block-head">
          <h2 className="block-title">전형별 위치</h2>
          <label className="inline">
            평균 기준
            <select value={basis} onChange={(e) => setBasis(e.target.value)}>
              {BASIS.map((b) => (
                <option key={b.key} value={b.key}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
          <span className="avg num">
            {termLabel(asOf)}까지 {avg ?? '–'}등급
          </span>
          <input className="field" value={kw} onChange={(e) => setKw(e.target.value)} placeholder="학과·대학 낱말(띄어 쓰면 여럿)" aria-label="학과 거르기" />
        </div>
        {cutoffs.length === 0 ? (
          <p className="muted">
            확인된 입결이 없습니다. 자료 폴더에서 입결 자료를 뽑고 확인하면 여기에 나옵니다.{' '}
            <button className="link-btn" onClick={() => setView('library')}>
              자료 폴더로
            </button>
          </p>
        ) : (
          <>
            {unverified > 0 && (
              <p className="notes single">
                교사가 확인하지 않은 입결 {unverified}줄은 띠를 정하지 않고 '미확인'으로 둡니다.{' '}
                <button className="link-btn small" onClick={() => setView('library')}>
                  입결 확인하러 가기
                </button>
              </p>
            )}
            <div className="table-wrap flat">
            <table className="table positions">
              <thead>
                <tr>
                  <th>위치</th>
                  <th>대학</th>
                  <th>학과</th>
                  <th>전형</th>
                  <th className="num">연도</th>
                  <th className="num">50% 컷</th>
                  <th className="num">70% 컷</th>
                  <th className="num" title="평균 − 70% 컷. 음수면 컷보다 좋음">차이</th>
                  <th>출처</th>
                </tr>
              </thead>
              <tbody>
                {positions.map(({ c, p }) => (
                  <tr key={c.id}>
                    <td>
                      <span className={'band b-' + p.band} title={p.reason}>
                        {p.band}
                      </span>
                    </td>
                    <td>{c.university}</td>
                    <td>{c.department}</td>
                    <td className="muted">{c.track}</td>
                    <td className="num">{c.year}</td>
                    <td className="num">{c.cut50 ?? '–'}</td>
                    <td className="num">{c.cut70 ?? '–'}</td>
                    <td className="num">{p.gap70 == null ? '–' : (p.gap70 > 0 ? '+' : '') + p.gap70}</td>
                    <td className="muted src-cell" title={c.source ?? ''}>{c.source ? '자료 폴더' : '없음'}</td>
                  </tr>
                ))}
                {!positions.length && (
                  <tr>
                    <td colSpan={9} className="muted empty-cell">
                      거른 낱말에 맞는 입결이 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
            <p className="note">
              코드로 계산합니다(AI 아님). 등급은 낮을수록 좋고, 안정은 평균이 50% 컷보다 {BAND_RULE.safeMargin} 이상 좋을 때, 적정은 70% 컷 이내, 상향은 70% 컷보다 {BAND_RULE.reachMargin} 이내로 나쁠 때, 그 밖은 도전입니다. 입결은 해마다 바뀌므로 연도를 함께 보세요.{' '}
              <button className="link-btn small" onClick={() => setAnalyzeTab('roadmap')}>
                학기별 로드맵으로
              </button>
            </p>
          </>
        )}
      </section>
    </div>
  )
}

function order(b: Band): number {
  return ['안정', '적정', '상향', '도전', '미확인'].indexOf(b)
}
