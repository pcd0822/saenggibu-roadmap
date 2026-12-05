// 입결 표 뽑기(코드). 자료 폴더의 '입결' 자료를 읽기만 해서 표 줄을 cutoffs 로 옮긴다.
// 머리 줄에 50%·70% 가 분명히 적힌 열만 컷으로 읽는다. '평균'·'최종' 같은 다른 열을 컷으로 바꿔 넣지 않는다.
// 뽑은 줄은 모두 미확인(verified=0)이며, 교사가 확인 화면에서 원문과 대조한 뒤에만 비교에 쓰인다.
import type { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { splitRow } from '@core/csv'
import { readDocument, type Page } from './readers'

export interface CutoffDraft {
  year: number
  university: string
  department: string
  track: string
  quota: number | null
  cut50: number | null
  cut70: number | null
  sourcePage: string | null
}

const H = {
  university: /^(대학|대학교|대학명)$/,
  department: /학과|학부|모집\s*단위|전공/,
  track: /전형/,
  quota: /모집\s*인원|인원/,
  cut50: /50\s*%|50%?\s*컷|50\s*퍼센트/,
  cut70: /70\s*%|70%?\s*컷|70\s*퍼센트/,
  year: /학년도|연도/
}

function cells(line: string): string[] {
  const l = line.trim()
  if (l.includes('|')) return l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
  if (l.includes('\t')) return l.split('\t').map((c) => c.trim())
  if (l.includes(',')) return splitRow(l)
  return []
}

const num = (s: string | undefined, lo: number, hi: number): number | null => {
  if (!s) return null
  const m = s.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)
  if (!m) return null
  const v = Number(m[0])
  return v >= lo && v <= hi ? v : null
}

export function extractCutoffs(pages: Page[], docYear: number | null): { rows: CutoffDraft[]; notes: string[] } {
  const rows: CutoffDraft[] = []
  const notes: string[] = []
  for (const p of pages) {
    let head: Record<keyof typeof H, number> | null = null
    let lastUni = ''
    for (const line of p.text.split('\n')) {
      const c = cells(line)
      if (c.length < 3) {
        head = c.length ? head : null
        continue
      }
      if (c.every((x) => /^:?-{2,}:?$/.test(x) || x === '')) continue // 마크다운 구분 줄
      const isHead = c.some((x) => /대학/.test(x)) && c.some((x) => H.department.test(x) || H.track.test(x)) && !c.some((x) => /^\d+(\.\d+)?$/.test(x))
      if (isHead) {
        const idx = {} as Record<keyof typeof H, number>
        for (const k of Object.keys(H) as (keyof typeof H)[]) idx[k] = c.findIndex((x) => H[k].test(x.replace(/\s+/g, ' ')))
        if (idx.university < 0) idx.university = c.findIndex((x) => /대학/.test(x))
        if (idx.cut50 < 0 && idx.cut70 < 0) notes.push(`${p.page ? p.page + ': ' : ''}50%·70% 컷 열이 없는 표는 건너뛰었습니다(머리 줄: ${c.join(', ').slice(0, 60)})`)
        head = idx.cut50 < 0 && idx.cut70 < 0 ? null : idx
        lastUni = ''
        continue
      }
      if (!head) continue
      const uni = (c[head.university] ?? '').trim() || lastUni
      if (uni) lastUni = uni
      const dept = head.department >= 0 ? (c[head.department] ?? '').trim() : ''
      const cut50 = head.cut50 >= 0 ? num(c[head.cut50], 1, 9) : null
      const cut70 = head.cut70 >= 0 ? num(c[head.cut70], 1, 9) : null
      if (!uni || !dept || (cut50 == null && cut70 == null)) continue
      const year = (head.year >= 0 ? num(c[head.year], 2000, 2100) : null) ?? docYear
      if (year == null) {
        notes.push(`${p.page ? p.page + ': ' : ''}연도를 알 수 없는 줄은 건너뛰었습니다. 자료 표에서 연도를 넣어 주세요.`)
        continue
      }
      rows.push({
        year,
        university: uni,
        department: dept,
        track: head.track >= 0 ? (c[head.track] ?? '').trim() : '',
        quota: head.quota >= 0 ? num(c[head.quota], 0, 5000) : null,
        cut50,
        cut70,
        sourcePage: p.page
      })
    }
  }
  return { rows, notes: [...new Set(notes)] }
}

/** 입결 자료 전체에서 다시 뽑는다. 확인된 줄은 그대로 두고, 그 자료의 미확인 줄만 바꾼다. */
export async function refreshCutoffs(db: DatabaseSync, root: string): Promise<{ added: number; kept: number; notes: string[] }> {
  const docs = db.prepare("SELECT id, rel_path, year FROM docs WHERE kind = '입결' AND included = 1 AND error IS NULL").all() as { id: number; rel_path: string; year: number | null }[]
  let added = 0
  let kept = 0
  const notes: string[] = []
  for (const d of docs) {
    let pages: Page[]
    try {
      pages = await readDocument(join(root, d.rel_path))
    } catch (e) {
      notes.push(`${d.rel_path}: 읽지 못했습니다(${e instanceof Error ? e.message : String(e)})`)
      continue
    }
    const { rows, notes: n } = extractCutoffs(pages, d.year)
    notes.push(...n.map((x) => `${d.rel_path.split('/').pop()} — ${x}`))
    const verified = db.prepare('SELECT year, university, department, track FROM cutoffs WHERE doc_id = ? AND verified = 1').all(d.id) as { year: number; university: string; department: string; track: string }[]
    const key = (r: { year: number; university: string; department: string; track: string }): string => `${r.year}|${r.university}|${r.department}|${r.track}`
    const vk = new Set(verified.map(key))
    kept += verified.length
    db.exec('BEGIN')
    try {
      db.prepare('DELETE FROM cutoffs WHERE doc_id = ? AND verified = 0').run(d.id)
      const ins = db.prepare('INSERT INTO cutoffs(year, university, department, track, quota, cut50, cut70, doc_id, source_page, verified) VALUES (?,?,?,?,?,?,?,?,?,0)')
      const seen = new Set<string>()
      for (const r of rows) {
        const k = key(r)
        if (vk.has(k) || seen.has(k)) continue
        seen.add(k)
        ins.run(r.year, r.university, r.department, r.track, r.quota, r.cut50, r.cut70, d.id, r.sourcePage)
        added++
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  if (!docs.length) notes.push("'입결'로 분류된 자료가 없습니다. 자료 폴더 표에서 유형을 확인하세요.")
  return { added, kept, notes }
}

export function updateCutoff(
  db: DatabaseSync,
  id: number,
  patch: Partial<{ year: number; university: string; department: string; track: string; quota: number | null; cut50: number | null; cut70: number | null; verified: boolean }>
): void {
  const cols: Record<string, string> = { year: 'year', university: 'university', department: 'department', track: 'track', quota: 'quota', cut50: 'cut50', cut70: 'cut70', verified: 'verified' }
  const sets: string[] = []
  const vals: (string | number | null)[] = []
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in cols)) continue
    if ((k === 'cut50' || k === 'cut70') && v != null && !(Number(v) >= 1 && Number(v) <= 9)) throw new Error('컷은 1~9 등급 사이 값입니다.')
    sets.push(`${cols[k]} = ?`)
    vals.push(k === 'verified' ? (v ? 1 : 0) : (v as string | number | null))
  }
  if (sets.length) db.prepare(`UPDATE cutoffs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id)
}
