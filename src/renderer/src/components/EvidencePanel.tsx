import { useApp } from '../store'
import { charCount, neisBytes } from '@core/neis'

export function EvidencePanel(): React.JSX.Element {
  const { evidence, togglePanel } = useApp()
  return (
    <aside className="panel" aria-label="근거 보기">
      <div className="panel-head">
        <h2>근거 보기</h2>
        <button className="icon-btn" aria-label="근거 보기 닫기" onClick={() => togglePanel(false)}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
      {evidence ? (
        <div className="panel-body">
          <p className="panel-kind">{evidence.kind === 'record' ? '생기부 기록' : evidence.kind === 'doc' ? '자료 폴더' : evidence.kind === 'link' ? '분석 근거' : '메모'}</p>
          <h3>{evidence.title}</h3>
          {evidence.body && <p className={evidence.kind === 'link' ? 'panel-note' : undefined}>{evidence.kind === 'link' ? evidence.body : null}</p>}
          {evidence.kind !== 'link' && <blockquote className={evidence.kind === 'doc' ? 'doc' : undefined}>{evidence.body}</blockquote>}
          {evidence.parts?.map((p, i) => (
            <div key={i} className="panel-part">
              <h4>{p.title}</h4>
              <blockquote>{p.body}</blockquote>
              {p.source && <p className="panel-src">{p.source}</p>}
            </div>
          ))}
          {evidence.kind !== 'link' && <dl className="meta">
            <dt>원문 위치</dt>
            <dd>{evidence.source ?? '자료에서 확인되지 않음'}</dd>
            {evidence.kind === 'record' && (
              <>
                <dt>분량</dt>
                <dd className="num">
                  {charCount(evidence.body)}자, NEIS {neisBytes(evidence.body)}바이트
                </dd>
              </>
            )}
          </dl>}
        </div>
      ) : (
        <p className="panel-empty">
          표나 연결도에서 항목을 고르면 원문과 출처가 여기에 나옵니다. AI가 만든 판단도 이곳에서 근거와 도구 호출 기록을 확인합니다.
        </p>
      )}
    </aside>
  )
}
