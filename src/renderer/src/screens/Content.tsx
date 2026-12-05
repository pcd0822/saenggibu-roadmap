// 학생 개별 가이드북 미리보기. 인쇄물은 화면 UI와 다른 문서 디자인(종이 여백·본문 10.5pt)을 쓴다.
import { useState } from 'react'
import { useApp } from '../store'
import { termLabel } from '@shared/types'

const CHAPTERS = [
  '나의 생기부 스토리 한눈에 보기',
  '역량 진단',
  '강점과 보완점',
  '학기별 로드맵',
  '이수 과목별 탐구 아이디어',
  '상담 후 실천 체크리스트'
]

export function Content(): React.JSX.Element | null {
  const { detail, asOf } = useApp()
  const [showAdmission, setShowAdmission] = useState(false)
  if (!detail) return null
  const { student } = detail

  return (
    <div className="content-screen">
      <div className="block-head">
        <h2 className="block-title">진로·진학 가이드북</h2>
        <label className="check">
          <input type="checkbox" checked={showAdmission} onChange={(e) => setShowAdmission(e.target.checked)} />
          입결·전형 위치를 학생에게 보여 주기
        </label>
        <button className="btn" disabled>PDF로 내보내기</button>
        <button className="btn" disabled>PPTX로 내보내기</button>
      </div>

      <div className="sheets">
        <article className="paper a4" aria-label="가이드북 1쪽 미리보기">
          <header className="doc-cover">
            <p className="doc-kicker">{termLabel(asOf)} 기준</p>
            <h1>{student.alias}의 생기부 로드맵</h1>
            <p className="doc-sub">희망 진로 {student.hopeCareer}</p>
          </header>
          <ol className="doc-toc">
            {CHAPTERS.map((c) => (
              <li key={c}>
                <span>{c}</span>
              </li>
            ))}
          </ol>
          <footer className="doc-foot">
            <span>AI 초안을 바탕으로 담임 교사가 검토해 배부합니다.</span>
            {!showAdmission && <span>입결·전형 위치는 이 판에서 뺐습니다.</span>}
          </footer>
        </article>
        <article className="paper a4" aria-label="가이드북 2쪽 미리보기">
          <h2 className="doc-h">1. 나의 생기부 스토리 한눈에 보기</h2>
          <p className="placeholder">연결 분석을 실행하면 학기별 활동 흐름과 이어진 주제가 여기에 들어갑니다.</p>
          <h2 className="doc-h">2. 역량 진단</h2>
          <p className="placeholder">학업, 진로, 공동체역량의 강점과 보완점을 쉬운 말로 풀어 씁니다. 기록 원문과 점수 근거는 학생용에서 자동으로 빠집니다.</p>
        </article>
      </div>
    </div>
  )
}
