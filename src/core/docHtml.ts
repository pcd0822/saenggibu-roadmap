// 문서 모델 → 인쇄용 HTML 한 장(A4). 미리보기 iframe 과 PDF 저장이 같은 HTML 을 쓴다.
// 화면 UI 와 다른 문서 디자인: 흰 종이, 본문 10pt, 장 제목에 굵은 선, 색은 초록 하나만.
import type { Block, Doc } from './docModel'

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function block(b: Block): string {
  switch (b.t) {
    case 'p':
      return `<p${b.muted ? ' class="muted"' : ''}>${esc(b.text)}</p>`
    case 'ul':
      return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
    case 'ol':
      return `<ol>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`
    case 'check':
      return `<ul class="check">${b.items.map((i) => `<li><span class="box"></span>${esc(i)}</li>`).join('')}</ul>`
    case 'table': {
      const cols = b.widths ? `<colgroup>${b.widths.map((w) => `<col style="width:${w}%">`).join('')}</colgroup>` : ''
      return `<table>${cols}<thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    }
    case 'lines':
      return `<div class="lines"><p class="q">${esc(b.label)}</p>${'<div class="ln"></div>'.repeat(b.n)}</div>`
    case 'kv':
      return `<dl class="kv">${b.pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
  }
}

const CSS = `
@page { size: A4; margin: 16mm 15mm 14mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: DocFont, 'Malgun Gothic', sans-serif; font-size: 10pt; line-height: 1.65; color: #1d1f22; word-break: keep-all; background: #fff; }
.sheet { max-width: 180mm; margin: 0 auto; }
@media screen { body { background: #ebe9e4; padding: 16px 0; } .sheet { background: #fff; padding: 16mm 15mm; box-shadow: 0 1px 3px rgba(0,0,0,.12); } }
header.cover { border-top: 5px solid #2e5e4e; padding-top: 14px; margin-bottom: 14px; }
.kicker { margin: 0 0 6px; font-size: 8.5pt; color: #5b6066; font-variant-numeric: tabular-nums; }
h1 { margin: 0; font-size: 19pt; line-height: 1.3; letter-spacing: -0.02em; font-weight: 750; }
.sub { margin: 6px 0 0; font-size: 9.5pt; color: #4a4f55; }
section { margin: 0 0 12px; break-inside: avoid-page; }
h2 { font-size: 11.5pt; margin: 0 0 6px; padding-bottom: 3px; border-bottom: 1.5px solid #1d1f22; letter-spacing: -0.01em; }
p { margin: 0 0 6px; }
.muted { color: #5b6066; font-size: 9pt; }
ul, ol { margin: 0 0 6px; padding-left: 18px; }
li { margin: 0 0 3px; }
ol li::marker { color: #2e5e4e; font-weight: 700; }
ul.check { list-style: none; padding-left: 0; }
ul.check li { display: flex; gap: 8px; align-items: flex-start; }
.box { flex: none; width: 11px; height: 11px; border: 1.2px solid #1d1f22; margin-top: 3px; }
table { width: 100%; border-collapse: collapse; margin: 0 0 6px; font-size: 9pt; table-layout: fixed; }
th { text-align: left; font-weight: 650; background: #f1efea; border-top: 1px solid #1d1f22; }
th, td { padding: 4px 6px; border-bottom: 1px solid #d9d6cf; vertical-align: top; overflow-wrap: anywhere; }
dl.kv { display: grid; grid-template-columns: 30mm 1fr; margin: 0 0 8px; border-top: 1px solid #d9d6cf; }
dl.kv dt, dl.kv dd { margin: 0; padding: 4px 6px; border-bottom: 1px solid #d9d6cf; }
dl.kv dt { font-weight: 650; color: #2e5e4e; font-size: 9pt; }
.lines { margin: 0 0 10px; break-inside: avoid; }
.lines .q { font-weight: 600; margin-bottom: 2px; }
.ln { height: 9mm; border-bottom: 1px solid #b9b5ad; }
footer { margin-top: 14px; padding-top: 6px; border-top: 1px solid #d9d6cf; font-size: 8pt; color: #5b6066; }
footer p { margin: 0 0 2px; }
/* 상담 카드: 한 장에 담는다 */
.card body, body.card { font-size: 9pt; line-height: 1.55; }
body.card h1 { font-size: 15pt; }
body.card .grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 8mm; }
body.card section { margin-bottom: 9px; }
body.card section.full { grid-column: 1 / -1; }
body.card h2 { font-size: 10.5pt; }
`

/** fontSrc: @font-face 의 src 값(url(...) 또는 data URL). 없으면 맑은 고딕으로 */
export function renderDocHtml(doc: Doc, fontSrc?: string): string {
  const face = fontSrc ? `@font-face { font-family: DocFont; src: ${fontSrc}; font-weight: 100 900; }` : ''
  const secs = doc.sections
    .map((s) => `<section class="${s.half ? 'half' : 'full'}">${s.heading ? `<h2>${esc(s.heading)}</h2>` : ''}${s.blocks.map(block).join('')}</section>`)
    .join('')
  const body = doc.kind === '상담카드' ? `<div class="grid">${secs}</div>` : secs
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>${face}${CSS}</style></head><body class="${doc.kind === '상담카드' ? 'card' : 'doc'}"><div class="sheet"><header class="cover"><p class="kicker">${esc(doc.kicker)}</p><h1>${esc(doc.title)}</h1><p class="sub">${esc(doc.subtitle)}</p></header>${body}<footer>${doc.footer.map((f) => `<p>${esc(f)}</p>`).join('')}</footer></div></body></html>`
}
