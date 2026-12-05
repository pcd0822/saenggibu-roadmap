import { useApp } from '../store'
import { filtered } from '../App'
import { termLabel } from '@shared/types'

export function Sidebar(): React.JSX.Element {
  const { students, query, setQuery, selectedId, select, openSettings, settings, view, setView, importPdf, openEditor } = useApp()
  const list = filtered(students, query)

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-name">생기부 로드맵</span>
        {settings?.demoMode && <span className="tag">가상 데이터</span>}
      </div>
      <label className="search">
        <span className="sr-only">학생 검색</span>
        <input
          id="student-search"
          type="search"
          placeholder="학생·진로 검색  Ctrl+K"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="list-head">
        <span>학생 {list.length}명</span>
        <span>마지막 기록</span>
      </div>
      <ul className="student-list" role="listbox" aria-label="학생 목록">
        {list.map((s) => (
          <li key={s.id}>
            <button
              role="option"
              aria-selected={view === 'student' && s.id === selectedId}
              className={'student-row' + (view === 'student' && s.id === selectedId ? ' selected' : '')}
              onClick={() => void select(s.id)}
            >
              <span className="alias">{s.alias}</span>
              <span className="last-term">{s.lastTermIndex ? termLabel(s.lastTermIndex).replace('학년 ', '-').replace('학기', '') : '없음'}</span>
              <span className="career">{s.hopeCareer || '희망 진로 미입력'}</span>
              {s.profileType && <span className="ptype">{s.profileType}</span>}
            </button>
          </li>
        ))}
        {list.length === 0 && students.length > 0 && <li className="list-empty">검색 결과가 없습니다.</li>}
      </ul>
      <nav className="side-actions" aria-label="자료와 설정">
        <button className="side-link" onClick={() => void importPdf()}>
          PDF 가져오기
        </button>
        <button className="side-link" onClick={async () => openEditor({ kind: 'new', alias: await window.api.nextAlias() })}>
          직접 입력
        </button>
        <button className={'side-link' + (view === 'library' ? ' current' : '')} aria-current={view === 'library' ? 'page' : undefined} onClick={() => setView('library')}>
          자료 폴더{settings?.referenceFolder ? '' : ' (미지정)'}
        </button>
        <button className="side-link" onClick={() => openSettings(true)}>
          설정
        </button>
      </nav>
    </aside>
  )
}
