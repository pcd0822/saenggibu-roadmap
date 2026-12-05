// 학기별 평균 등급 꺾은선. 등급은 작을수록 좋으므로 1등급이 위에 오도록 뒤집어 그린다.
import { termLabel } from '@shared/types'

interface Props {
  points: { termIndex: number; avg: number | null }[]
}

const W = 420
const H = 150
const PAD = { l: 26, r: 16, t: 24, b: 26 }

export function TrendLine({ points }: Props): React.JSX.Element {
  const vals = points.filter((p) => p.avg != null) as { termIndex: number; avg: number }[]
  const lo = 1
  const hi = Math.max(5, Math.ceil(Math.max(...vals.map((v) => v.avg), 1)))
  const INSET = 22 // 첫·마지막 점의 값 라벨이 축 글자와 겹치지 않도록 안쪽으로 들인다
  const x = (t: number): number => PAD.l + INSET + ((t - 1) / 5) * (W - PAD.l - PAD.r - INSET * 2)
  const y = (g: number): number => PAD.t + ((g - lo) / (hi - lo)) * (H - PAD.t - PAD.b)
  const path = vals.map((v, i) => `${i ? 'L' : 'M'}${x(v.termIndex).toFixed(1)},${y(v.avg).toFixed(1)}`).join(' ')
  const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)

  return (
    <svg className="trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="학기별 평균 등급 꺾은선">
      {ticks.map((g) => (
        <g key={g}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} className="grid" />
          <text x={PAD.l - 10} y={y(g) + 4} className="axis" textAnchor="end">{g}</text>
        </g>
      ))}
      {[1, 2, 3, 4, 5, 6].map((t) => (
        <text key={t} x={x(t)} y={H - 6} className="axis" textAnchor="middle">
          {termLabel(t).replace('학년 ', '-').replace('학기', '')}
        </text>
      ))}
      {vals.length > 1 && <path d={path} className="line" />}
      {vals.map((v) => (
        <g key={v.termIndex}>
          <circle cx={x(v.termIndex)} cy={y(v.avg)} r={3.5} className="dot" />
          <text x={x(v.termIndex)} y={y(v.avg) - 8} className="val" textAnchor="middle">{v.avg.toFixed(2)}</text>
        </g>
      ))}
    </svg>
  )
}
