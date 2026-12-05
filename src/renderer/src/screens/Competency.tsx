// 3개 역량 진단 틀. 역량은 색 세 가지가 아니라 포인트 색 명도·선 모양·직접 쓴 라벨로 구분한다.
import { useApp } from '../store'

export const COMPETENCIES = [
  { key: 'academic', label: '학업역량', items: ['학업성취도', '학업태도', '탐구력'], cls: 'c-academic' },
  { key: 'career', label: '진로역량', items: ['전공 관련 교과 이수 노력', '전공 관련 교과 성취도', '전공에 대한 관심과 이해', '진로 탐색 활동과 경험'], cls: 'c-career' },
  { key: 'community', label: '공동체역량', items: ['협업과 소통 능력', '나눔과 배려', '성실성과 규칙 준수', '리더십'], cls: 'c-community' }
] as const

export function Competency(): React.JSX.Element | null {
  const { detail } = useApp()
  if (!detail) return null
  const o = detail.original

  return (
    <div className="split competency">
      <section className="block">
        <h2 className="block-title">3축 비교</h2>
        <Radar values={o ? [o.academic, o.career, o.community] : [null, null, null]} />
        <p className="note">
          실선은 컨설팅 PDF의 원본 점수(역량마다 100점 만점, PDF 발급 시점 기준)입니다. 앱의 분석값은 분석을 실행하면 점선으로 겹쳐 그립니다.
        </p>
      </section>
      <section className="block">
        <h2 className="block-title">세부 항목</h2>
        <table className="table items">
          <thead>
            <tr>
              <th>역량</th>
              <th>세부 항목</th>
              <th>수준</th>
              <th className="num">근거 기록</th>
            </tr>
          </thead>
          <tbody>
            {COMPETENCIES.map((c) =>
              c.items.map((it, i) => (
                <tr key={c.key + it}>
                  {i === 0 && (
                    <th rowSpan={c.items.length} className={'comp-name ' + c.cls}>
                      <span className="comp-swatch" aria-hidden="true" />
                      {c.label}
                    </th>
                  )}
                  <td>{it}</td>
                  <td className="muted">분석 전</td>
                  <td className="num muted">–</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <p className="note">수준은 AI 제안값이며 교사가 고칠 수 있습니다. 고친 값이 우선하고 수정 이력이 남습니다.</p>
      </section>
    </div>
  )
}

function Radar({ values }: { values: (number | null)[] }): React.JSX.Element {
  const S = 100
  const C = S / 2
  const R = 104
  const ang = [-90, 30, 150].map((d) => (d * Math.PI) / 180)
  const pt = (i: number, r: number): [number, number] => [C + r * Math.cos(ang[i]), C + r * Math.sin(ang[i])]
  const ring = (f: number): string => ang.map((_, i) => pt(i, R * f).join(',')).join(' ')
  const has = values.every((v) => v != null)
  const poly = has ? values.map((v, i) => pt(i, (R * (v as number)) / S).join(',')).join(' ') : ''
  const labels = ['학업역량', '진로역량', '공동체역량']

  return (
    <svg className="radar" viewBox={`0 0 ${S} ${S}`} role="img" aria-label={'역량 3축: ' + labels.map((l, i) => `${l} ${values[i] ?? '없음'}`).join(', ')}>
      {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={ring(f)} className="ring" />)}
      {ang.map((_, i) => {
        const [x, y] = pt(i, R)
        return <line key={i} x1={C} y1={C} x2={x} y2={y} className="spoke" />
      })}
      {has && <polygon points={poly} className="shape original" />}
      {labels.map((l, i) => {
        const [x, y] = pt(i, R + 22)
        return (
          <text key={l} x={x} y={y} textAnchor="middle" className="radar-label">
            <tspan x={x}>{l}</tspan>
            <tspan x={x} dy="15" className="radar-val">{values[i] ?? '–'}</tspan>
          </text>
        )
      })}
    </svg>
  )
}
