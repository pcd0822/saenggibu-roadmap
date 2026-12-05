// 문서 모델 → PPTX(16:9). 장마다 한 장에서 시작해, 넘치면 '(이어서)' 장으로 나눈다.
// 글꼴은 받는 PC 에 흔한 맑은 고딕. 색은 문서와 같은 초록 하나만 쓴다.
import PptxGenJS from 'pptxgenjs'
import type { Block, Doc } from '../core/docModel'

const FONT = 'Malgun Gothic'
const INK = '1D1F22'
const MUTED = '5B6066'
const ACCENT = '2E5E4E'
const W = 13.333
const X = 0.7
const CW = W - 2 * X
const BOTTOM = 6.9

const lines = (s: string, perLine: number): number => Math.max(1, Math.ceil(s.length / perLine))

function heightOf(b: Block): number {
  switch (b.t) {
    case 'p':
      return lines(b.text, 80) * 0.32 + 0.1
    case 'ul':
    case 'ol':
    case 'check':
      return b.items.reduce((h, i) => h + lines(i, 76) * 0.32 + 0.04, 0.1)
    case 'table':
      return 0.4 + b.rows.reduce((h, r) => h + Math.max(...r.map((c, k) => lines(c, Math.max(8, ((b.widths?.[k] ?? 100 / r.length) / 100) * 90)))) * 0.3 + 0.08, 0) + 0.1
    case 'lines':
      return 0.36 + b.n * 0.42 + 0.1
    case 'kv':
      return b.pairs.reduce((h, [, v]) => h + lines(v, 62) * 0.3 + 0.08, 0.1)
  }
}

function draw(slide: PptxGenJS.Slide, b: Block, y: number): void {
  const h = heightOf(b)
  const base = { x: X, y, w: CW, fontFace: FONT, fontSize: 14, color: INK, valign: 'top' as const, margin: 0 }
  switch (b.t) {
    case 'p':
      slide.addText(b.text, { ...base, h, color: b.muted ? MUTED : INK, fontSize: b.muted ? 12 : 14 })
      return
    case 'ul':
    case 'ol':
    case 'check':
      slide.addText(
        b.items.map((t) => ({ text: (b.t === 'check' ? '☐  ' : '') + t, options: { bullet: b.t === 'ol' ? { type: 'number' as const } : b.t === 'ul' ? true : false, breakLine: true, paraSpaceAfter: 4 } })),
        { ...base, h }
      )
      return
    case 'table': {
      const colW = (b.widths ?? b.head.map(() => 100 / b.head.length)).map((w) => (w / 100) * CW)
      const head = b.head.map((t) => ({ text: t, options: { bold: true, fill: { color: 'F1EFEA' }, color: INK } }))
      slide.addTable([head, ...b.rows.map((r) => r.map((t) => ({ text: t })))], {
        x: X,
        y,
        w: CW,
        colW,
        fontFace: FONT,
        fontSize: 12,
        color: INK,
        border: { type: 'solid', pt: 0.75, color: 'D9D6CF' },
        margin: 0.06,
        valign: 'top'
      })
      return
    }
    case 'lines':
      slide.addText(b.label, { ...base, h: 0.34, bold: true })
      for (let i = 0; i < b.n; i++) slide.addShape('line', { x: X, y: y + 0.36 + (i + 1) * 0.42, w: CW, h: 0, line: { color: 'B9B5AD', width: 0.75 } })
      return
    case 'kv': {
      let yy = y
      for (const [k, v] of b.pairs) {
        const hh = lines(v, 62) * 0.3 + 0.08
        slide.addText(k, { ...base, y: yy, w: 2.6, h: hh, bold: true, color: ACCENT, fontSize: 12 })
        slide.addText(v, { ...base, x: X + 2.8, y: yy, w: CW - 2.8, h: hh, fontSize: 13 })
        slide.addShape('line', { x: X, y: yy + hh, w: CW, h: 0, line: { color: 'D9D6CF', width: 0.5 } })
        yy += hh
      }
      return
    }
  }
}

export async function docToPptx(doc: Doc): Promise<Buffer> {
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = doc.title

  const cover = pptx.addSlide()
  cover.background = { color: 'FFFFFF' }
  cover.addShape('rect', { x: 0, y: 0, w: W, h: 0.18, fill: { color: ACCENT }, line: { color: ACCENT } })
  cover.addText(doc.kicker, { x: X, y: 2.2, w: CW, h: 0.4, fontFace: FONT, fontSize: 14, color: MUTED, margin: 0 })
  cover.addText(doc.title, { x: X, y: 2.7, w: CW, h: 1.1, fontFace: FONT, fontSize: 40, bold: true, color: INK, margin: 0 })
  cover.addText(doc.subtitle, { x: X, y: 3.9, w: CW, h: 0.5, fontFace: FONT, fontSize: 16, color: '4A4F55', margin: 0 })
  // 제목 없는 첫머리 글은 표지에 함께 싣는다
  const intro = doc.sections.filter((x) => !x.heading).flatMap((x) => x.blocks).flatMap((b) => (b.t === 'p' ? [b.text] : []))
  if (intro.length) cover.addText(intro.join(' '), { x: X, y: 4.7, w: CW * 0.8, h: 1.4, fontFace: FONT, fontSize: 14, color: INK, valign: 'top', margin: 0 })
  cover.addText(doc.footer.join('  ·  '), { x: X, y: 6.7, w: CW, h: 0.4, fontFace: FONT, fontSize: 11, color: MUTED, margin: 0 })

  let n = 0
  for (const s of doc.sections.filter((x) => x.heading)) {
    let slide: PptxGenJS.Slide | null = null
    let y = 0
    const start = (cont: boolean): void => {
      slide = pptx.addSlide()
      n++
      slide.addText(s.heading + (cont ? ' (이어서)' : ''), { x: X, y: 0.45, w: CW, h: 0.6, fontFace: FONT, fontSize: 24, bold: true, color: INK, margin: 0 })
      slide.addShape('line', { x: X, y: 1.1, w: CW, h: 0, line: { color: INK, width: 1.5 } })
      slide.addText(String(n), { x: W - X - 1, y: 7.0, w: 1, h: 0.3, fontFace: FONT, fontSize: 10, color: MUTED, align: 'right', margin: 0 })
      y = 1.35
    }
    start(false)
    for (const b of s.blocks) {
      const h = heightOf(b)
      if (y + h > BOTTOM && y > 1.4) start(true)
      draw(slide!, b, y)
      y += h + 0.12
    }
  }
  return (await pptx.write({ outputType: 'nodebuffer' })) as Buffer
}
