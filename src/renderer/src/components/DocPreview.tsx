// 문서 미리보기: PDF 로 찍힐 HTML 을 그대로 iframe 에 띄운다(미리보기 = 결과물).
// iframe 은 A4 너비로 그리고, 자리가 좁으면 통째로 줄여 보여 준다(글이 다시 흐르지 않게).
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Doc } from '@core/docModel'
import { renderDocHtml } from '@core/docHtml'
import { previewFont } from '../docInput'

const PAGE_W = 820 // A4 210mm(약 794px) + 스크롤 막대

export function DocPreview({ doc, height = 1120 }: { doc: Doc; height?: number }): React.JSX.Element {
  const html = useMemo(() => renderDocHtml(doc, previewFont()), [doc])
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / PAGE_W)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className="doc-preview-box" style={{ height: height * scale }}>
      <iframe
        className="doc-preview"
        title={`${doc.kind} 미리보기`}
        srcDoc={html}
        sandbox="allow-same-origin"
        style={{ width: PAGE_W, height, transform: `scale(${scale})`, transformOrigin: '0 0' }}
      />
    </div>
  )
}
