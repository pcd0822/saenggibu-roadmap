import { useApp } from '../store'
import { AREAS, AREA_LABEL, termLabel } from '@shared/types'
import { overallAverage, termAverages, volumeGrid } from '@core/summary'
import { TrendLine } from '../components/TrendLine'

export function Diagnose(): React.JSX.Element | null {
  const { detail, asOf, showEvidence } = useApp()
  if (!detail) return null
  const { student, records, grades, courses, original } = detail
  const grid = volumeGrid(records, asOf)
  const avgs = termAverages(grades, asOf)
  const terms = Object.keys(grid).map(Number)
  const gapCount = terms.reduce((n, t) => n + AREAS.filter((a) => grid[t][a] === 0).length, 0)
  const done = courses.filter((c) => c.status === '이수')
  const planned = courses.filter((c) => c.status === '이수예정')

  return (
    <div className="screen diagnose">
      <section className="block">
        <h2 className="block-title">한 장 요약</h2>
        <dl className="facts">
          <div><dt>희망 진로</dt><dd>{student.hopeCareer || '미입력'}</dd></div>
          <div><dt>교육과정</dt><dd>{student.curriculum} 개정</dd></div>
          <div><dt>기준 시점(까지)</dt><dd>{termLabel(asOf)}</dd></div>
          <div><dt>전교과 평균</dt><dd className="num">{fmt(overallAverage(grades, asOf))}등급</dd></div>
          <div><dt>국영수사과</dt><dd className="num">{fmt(overallAverage(grades, asOf, ['국어', '영어', '수학', '사회', '과학']))}등급</dd></div>
          <div><dt>기록 공백</dt><dd className="num">{gapCount}칸</dd></div>
        </dl>
      </section>

      <div className="split">
        <section className="block">
          <h2 className="block-title">학기별 성적 추이</h2>
          <TrendLine points={avgs} />
          <table className="table compact">
            <thead>
              <tr>
                <th>학기</th>
                {avgs.map((a) => <th key={a.termIndex} className="num">{termLabel(a.termIndex).replace('학년 ', '-').replace('학기', '')}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>평균 등급</th>
                {avgs.map((a) => <td key={a.termIndex} className="num">{fmt(a.avg)}</td>)}
              </tr>
            </tbody>
          </table>
          <p className="note">단위수 가중 평균. 석차등급이 없는 과목은 뺐습니다.</p>
        </section>

        <section className="block">
          <h2 className="block-title">이수 과목</h2>
          <h3 className="sub">이수 {done.length}</h3>
          <p className="chips">{done.map((c) => <span key={c.id} className="chip">{c.subject}</span>)}</p>
          <h3 className="sub">이수 예정 {planned.length}</h3>
          <p className="chips">
            {planned.length ? planned.map((c) => <span key={c.id} className="chip planned">{c.subject}</span>) : <span className="muted">없음</span>}
          </p>
        </section>
      </div>

      <section className="block">
        <h2 className="block-title">영역별 기록 분량 (글자 수)</h2>
        <table className="table volume">
          <thead>
            <tr>
              <th>영역</th>
              {terms.map((t) => <th key={t} className="num">{termLabel(t)}</th>)}
            </tr>
          </thead>
          <tbody>
            {AREAS.map((a) => (
              <tr key={a}>
                <th>{AREA_LABEL[a]}</th>
                {terms.map((t) => {
                  const v = grid[t][a]
                  const recs = records.filter((r) => r.termIndex === t && r.area === a)
                  return (
                    <td key={t} className={'num' + (v === 0 ? ' gap' : '')}>
                      {v === 0 ? (
                        '공백'
                      ) : (
                        <button
                          className="cell-link"
                          onClick={() =>
                            showEvidence({
                              kind: 'record',
                              title: `${termLabel(t)} ${AREA_LABEL[a]}`,
                              body: recs.map((r) => (r.subject ? `[${r.subject}] ` : '') + r.text).join('\n\n'),
                              source: recs.map((r) => r.sourceRef).filter(Boolean).join(', ') || null
                            })
                          }
                        >
                          {v}
                        </button>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="block original">
        <h2 className="block-title">
          원본 진단 <span className="src">컨설팅 PDF가 제시한 값 · 앱 분석과 별개</span>
        </h2>
        {original ? (
          <dl className="facts">
            <div><dt>학업역량</dt><dd className="num">{original.academic ?? '없음'} / 100</dd></div>
            <div><dt>진로역량</dt><dd className="num">{original.career ?? '없음'} / 100</dd></div>
            <div><dt>공동체역량</dt><dd className="num">{original.community ?? '없음'} / 100</dd></div>
            <div><dt>활동 유형</dt><dd>{original.type ?? '없음'}</dd></div>
            <div><dt>출처</dt><dd>{original.sourceRef ?? '자료에서 확인되지 않음'}</dd></div>
          </dl>
        ) : (
          <p className="muted">가져온 컨설팅 PDF가 없습니다.</p>
        )}
      </section>
    </div>
  )
}

const fmt = (n: number | null): string => (n == null ? '–' : n.toFixed(2))
