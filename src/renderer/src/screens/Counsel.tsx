import { useApp } from '../store'
import { termLabel } from '@shared/types'

export function Counsel(): React.JSX.Element | null {
  const { detail, asOf } = useApp()
  if (!detail) return null
  return (
    <div className="split counsel">
      <section className="block">
        <h2 className="block-title">상담 카드 (A4 한 장)</h2>
        <div className="paper small" aria-label="상담 카드 미리보기">
          <header className="paper-head">
            <strong>{detail.student.alias} 상담 카드</strong>
            <span>{termLabel(asOf)} 기준</span>
          </header>
          {['강점 3', '보완할 점 3', '핵심 질문 5', '권장 활동 3', '전형별 위치'].map((h) => (
            <div key={h} className="paper-sec">
              <h4>{h}</h4>
              <p className="placeholder">분석 결과가 채워지면 여기에 들어갑니다.</p>
            </div>
          ))}
        </div>
      </section>
      <section className="block">
        <div className="block-head">
          <h2 className="block-title">상담 일지</h2>
          <button className="btn" disabled title="상담 일지는 다음 단계에서 열립니다">
            새 일지
          </button>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>날짜</th>
              <th>논의 내용</th>
              <th>합의 사항</th>
              <th>다음 상담</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={4} className="muted">아직 상담 기록이 없습니다.</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  )
}
