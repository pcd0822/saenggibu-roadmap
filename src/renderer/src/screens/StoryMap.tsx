// 기록 연결도: 가로 학기 6칸 × 세로 영역 5줄. 나이스 기재란처럼 괘선 격자 위에 기록 조각을 놓는다.
// 연결선(직각 꺾은선)과 고립 표시는 연결 분석을 돌린 뒤 그린다.
import { useApp } from '../store'
import { ALL_TERMS, AREAS, AREA_LABEL, termLabel } from '@shared/types'

export function StoryMap(): React.JSX.Element | null {
  const { detail, asOf, showEvidence } = useApp()
  if (!detail) return null
  const { records } = detail

  return (
    <section className="block storymap-wrap">
      <div className="block-head">
        <h2 className="block-title">기록 연결도</h2>
        <p className="status-line">
          연결 분석을 아직 실행하지 않았습니다. 기록 {records.length}건을 학기와 영역에 놓았습니다.
        </p>
        <button className="btn" disabled title="AI 연결 설정이 필요합니다">
          연결 분석 실행
        </button>
      </div>

      <div className="storymap" role="grid" aria-label="학기와 영역별 기록">
        <div className="sm-corner" />
        {ALL_TERMS.map((t) => (
          <div key={t} role="columnheader" className={'sm-col-head' + (t > asOf ? ' future' : '')}>
            {termLabel(t)}
            {t === asOf + 1 && <span className="future-label">남은 학기</span>}
          </div>
        ))}
        {AREAS.map((a) => (
          <div key={a} className="sm-row" role="row">
            <div role="rowheader" className="sm-row-head">{AREA_LABEL[a]}</div>
            {ALL_TERMS.map((t) => {
              const recs = records.filter((r) => r.termIndex === t && r.area === a)
              return (
                <div key={t} role="gridcell" className={'sm-cell' + (t > asOf ? ' future' : '')}>
                  {recs.map((r) => (
                    <button
                      key={r.id}
                      className="piece"
                      onClick={() =>
                        showEvidence({
                          kind: 'record',
                          title: `${termLabel(t)} ${AREA_LABEL[a]}${r.subject ? ` (${r.subject})` : ''}`,
                          body: r.text,
                          source: r.sourceRef
                        })
                      }
                    >
                      {r.subject && <span className="piece-subject">{r.subject}</span>}
                      <span className="piece-text">{r.text}</span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        ))}
      </div>

      <ul className="legend" aria-label="연결 종류">
        <li><svg width="28" height="8" aria-hidden="true"><path d="M0 4h28" className="lk deep" /></svg>주제 심화</li>
        <li><svg width="28" height="8" aria-hidden="true"><path d="M0 4h28" className="lk motive" /></svg>동기에서 탐구로</li>
        <li><svg width="28" height="8" aria-hidden="true"><path d="M0 4h28" className="lk fuse" /></svg>교과 융합</li>
        <li><svg width="28" height="8" aria-hidden="true"><path d="M0 4h28" className="lk career" /></svg>진로 일관성</li>
        <li><span className="piece-iso" aria-hidden="true" />고립 기록</li>
      </ul>
    </section>
  )
}
