import { useApp, type AnalyzeTab } from '../store'
import { StoryMap } from './StoryMap'
import { Competency } from './Competency'

const TABS: { key: AnalyzeTab; label: string }[] = [
  { key: 'story', label: '기록 연결도' },
  { key: 'competency', label: '3개 역량 진단' },
  { key: 'design', label: '과목·성적 맞춤 설계' },
  { key: 'roadmap', label: '학기별 로드맵' }
]

export function Analyze(): React.JSX.Element {
  const { analyzeTab, setAnalyzeTab } = useApp()
  return (
    <div className="screen analyze">
      <div className="tabs" role="tablist" aria-label="분석 항목">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={analyzeTab === t.key}
            className={'tab' + (analyzeTab === t.key ? ' current' : '')}
            onClick={() => setAnalyzeTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {analyzeTab === 'story' && <StoryMap />}
      {analyzeTab === 'competency' && <Competency />}
      {analyzeTab === 'design' && (
        <NotYet
          title="과목·성적 맞춤 설계"
          text="이수 과목과 진로 주제어로 탐구활동 후보를 만들고, 확인된 입결 정리표와 성적을 비교해 설계 방향 한 장을 만듭니다. 자료 폴더 색인과 입결 확인이 끝나면 열립니다."
        />
      )}
      {analyzeTab === 'roadmap' && (
        <NotYet
          title="학기별 로드맵"
          text="기준 시점 뒤의 남은 학기에 영역별 활동 항목을 놓습니다. 연결도와 역량 진단의 강점·약점이 재료가 됩니다."
        />
      )}
    </div>
  )
}

export function NotYet({ title, text }: { title: string; text: string }): React.JSX.Element {
  return (
    <section className="block not-yet">
      <h2 className="block-title">{title}</h2>
      <p>{text}</p>
    </section>
  )
}
