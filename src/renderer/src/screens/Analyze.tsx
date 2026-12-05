import { useApp, type AnalyzeTab } from '../store'
import { StoryMap } from './StoryMap'
import { Competency } from './Competency'
import { Design } from './Design'
import { Roadmap } from './Roadmap'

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
      {analyzeTab === 'design' && <Design />}
      {analyzeTab === 'roadmap' && <Roadmap />}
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
