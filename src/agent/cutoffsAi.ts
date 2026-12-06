// 입결 AI 정리(선택). 규칙으로 못 읽은 쪽(PDF·한글·워드 표, 낯선 열 이름)을 AI 에 보내 줄 단위로 정리한다.
// 돌아온 결과는 그대로 믿지 않는다: 원문에 없는 숫자·학과·대학, '평균·최저' 같은 열을 컷으로 맞춘 줄은 버린다.
// 남은 줄은 모두 '확인 전'(verified=0)·method='ai' 로 들어가고, 교사가 확인해야 위치 계산에 쓰인다.
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { Pseudonymizer, type MaskTerm } from './pseudonymize'
import type { Provider, ToolSpec } from './providers/types'
import { ProviderError } from './providers/types'
import { blocksToText, readLayout } from './tables'
import { cutKind, forgetSkipped, type SkippedPart } from './cutoffs'

/** 한 번에 보내는 쪽 글 길이와 쪽 수 상한 */
export const MAX_CHARS = 6000
export const MAX_PARTS = 12

const Submit = z.object({
  rows: z
    .array(
      z.object({
        year: z.number().int().nullable().describe('학년도. 표·제목에 없으면 null'),
        university: z.string().max(40).describe('대학 이름. 표에 없으면 안내에 적힌 자료의 대학'),
        department: z.string().max(60).describe('학과·모집단위. 원문 글자 그대로'),
        track: z.string().max(60).describe('전형 이름. 원문 글자 그대로, 없으면 빈 글자'),
        quota: z.number().nullable().describe('모집인원. 없으면 null'),
        cut50: z.number().nullable().describe('50% 컷(등급). 원문 숫자 그대로, 없으면 null'),
        cut70: z.number().nullable().describe('70% 컷(등급). 원문 숫자 그대로, 없으면 null'),
        label50: z.string().max(60).nullable().describe('cut50 을 가져온 원문 열 이름(예: 최종등록자 50%, 등록자 중위)'),
        label70: z.string().max(60).nullable().describe('cut70 을 가져온 원문 열 이름')
      })
    )
    .max(200)
})
type SubmitT = z.infer<typeof Submit>
type AiRow = SubmitT['rows'][number]

export const CUTOFF_SYSTEM = `당신은 대학 입시 결과(입결) 자료의 표를 줄 단위 자료로 옮기는 조수입니다.
규칙:
1. 50% 컷은 '50%', '50% 컷', '50%cut', '중위', '중앙값'처럼 합격자·등록자 가운데 50% 위치를 뜻하는 열에서만 가져옵니다. 70% 컷은 '70%'를 뜻하는 열에서만 가져옵니다.
2. '평균', '최저', '최고', '최초합격 평균'처럼 다른 통계 열의 값을 50%·70% 컷으로 바꿔 넣지 않습니다. 해당 열이 없으면 null 로 둡니다.
3. 숫자는 원문에 적힌 그대로 옮깁니다. 계산하거나 반올림하거나 짐작하지 않습니다.
4. 학과·전형·대학 이름은 원문 글자 그대로 씁니다. 표에 대학 열이 없으면 안내에 적힌 자료의 대학을 씁니다.
5. 컷 값을 가져온 원문 열 이름을 label50·label70 에 적습니다. 두 줄 머리글이면 위·아래 글자를 이어 적습니다.
6. 연도별로 열이 나뉜 표는 연도마다 따로 한 줄씩 냅니다.
7. 입결 표가 아니거나 확실하지 않은 줄은 내지 않습니다.
결과는 submit_cutoffs 도구로 한 번만 제출합니다.`

export interface AiPart extends SkippedPart {
  text: string
  docYear: number | null
  docUniversity: string | null
}

export function buildCutoffUser(p: AiPart): string {
  return [
    `자료: ${p.file.split('/').pop()}${p.page ? ` (${p.page})` : ''}`,
    `자료의 연도: ${p.docYear ?? '알 수 없음'}`,
    `자료의 대학: ${p.docUniversity ?? '알 수 없음'}`,
    '',
    '원문:',
    p.text.slice(0, MAX_CHARS)
  ].join('\n')
}

const squash = (s: string): string => s.replace(/\s+/g, '')

/** 원문에 든 숫자 모양(2.10 → 2.1 로 맞춤) */
function numbersIn(text: string): Set<number> {
  return new Set([...text.replace(/(\d),(\d{3})/g, '$1$2').matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0])))
}

/** 열 이름 낱말이 모두 원문에 있는가(두 줄 머리글은 떨어져 있어도 된다) */
function labelIn(label: string, text: string): boolean {
  const words = label.split(/[\s/·,()]+/).filter((w) => w.length > 0)
  return words.length > 0 && words.every((w) => text.includes(w))
}

export interface CheckedRow {
  year: number
  university: string
  department: string
  track: string
  quota: number | null
  cut50: number | null
  cut70: number | null
  sourceLabel: string
}

/** AI 가 낸 줄을 원문과 대조한다. 확인되지 않는 값은 버리고, 컷이 하나도 남지 않은 줄은 뺀다. */
export function checkAiRows(rows: AiRow[], text: string, docYear: number | null, docUniversity: string | null): { rows: CheckedRow[]; dropped: number } {
  const nums = numbersIn(text)
  const flat = squash(text)
  const out: CheckedRow[] = []
  const seen = new Set<string>()
  let dropped = 0
  for (const r of rows) {
    const cut = (v: number | null, label: string | null, want: 50 | 70): number | null => {
      if (v == null || !(v >= 1 && v <= 9) || !nums.has(v)) return null
      if (!label || cutKind(label) !== want || !labelIn(label, text)) return null
      return v
    }
    const cut50 = cut(r.cut50, r.label50, 50)
    const cut70 = cut(r.cut70, r.label70, 70)
    const dept = r.department.trim()
    const uni = r.university.trim()
    const uniOk = !!uni && (flat.includes(squash(uni)) || uni === docUniversity)
    const year = r.year != null && r.year >= 2000 && r.year <= 2100 && (nums.has(r.year) || r.year === docYear) ? r.year : docYear
    if ((cut50 == null && cut70 == null) || !dept || !flat.includes(squash(dept)) || !uniOk || year == null) {
      dropped++
      continue
    }
    const track = r.track.trim() && flat.includes(squash(r.track)) ? r.track.trim() : ''
    const k = `${year}|${uni}|${dept}|${track}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push({
      year,
      university: uni,
      department: dept,
      track,
      quota: r.quota != null && nums.has(r.quota) && r.quota >= 0 && r.quota <= 5000 ? r.quota : null,
      cut50,
      cut70,
      sourceLabel: [cut50 != null && `50%: ${r.label50}`, cut70 != null && `70%: ${r.label70}`].filter(Boolean).join(' / ')
    })
  }
  return { rows: out, dropped }
}

/** 건너뛴 쪽의 원문을 다시 읽어 보낼 묶음을 만든다(최대 MAX_PARTS 쪽) */
export async function loadParts(db: DatabaseSync, root: string, skipped: SkippedPart[]): Promise<AiPart[]> {
  const parts: AiPart[] = []
  const cache = new Map<string, { page: string | null; text: string }[]>()
  for (const s of skipped.slice(0, MAX_PARTS)) {
    const d = db.prepare('SELECT year, university FROM docs WHERE id = ?').get(s.docId) as { year: number | null; university: string | null } | undefined
    if (!d) continue
    let pages = cache.get(s.file)
    if (!pages) {
      // 칸을 다시 세운 표(병합 머리글 펼침)를 보낸다 — 글자만 이은 원문보다 AI 가 열을 훨씬 정확히 짝짓는다
      pages = (await readLayout(join(root, s.file))).map((p) => ({ page: p.page, text: blocksToText(p.blocks) }))
      cache.set(s.file, pages)
    }
    const pg = pages.find((x) => x.page === s.page)
    if (pg) parts.push({ ...s, text: pg.text, docYear: d.year, docUniversity: d.university })
  }
  return parts
}

export function previewCutoffAi(parts: AiPart[], maskTerms: MaskTerm[]): { system: string; user: string; replaced: { token: string; kind: string }[] } {
  const p = new Pseudonymizer(maskTerms)
  const user = parts.map((x) => p.mask(buildCutoffUser(x))).join('\n\n──────── 다음 쪽(따로 보냄) ────────\n\n')
  return { system: CUTOFF_SYSTEM, user, replaced: p.replaced() }
}

export interface CutoffAiResult {
  ok: boolean
  error?: string
  added: number
  dropped: number
  parts: number
  failed: string[] // 정리하지 못한 쪽
  left: number // 이번에 보내지 못하고 남은 쪽
}

/** 쪽마다 따로 보내 정리하고, 검증을 통과한 줄만 넣는다. 같은 쪽을 다시 정리하면 그 쪽의 확인 전 AI 줄을 바꾼다. */
export async function organizeCutoffs(
  db: DatabaseSync,
  parts: AiPart[],
  totalSkipped: number,
  maskTerms: MaskTerm[],
  provider: Provider,
  model: string,
  signal?: AbortSignal
): Promise<CutoffAiResult> {
  let added = 0
  let dropped = 0
  const failed: string[] = []
  let firstError: string | null = null
  for (const part of parts) {
    if (signal?.aborted) break
    const where = `${part.file.split('/').pop()}${part.page ? ' ' + part.page : ''}`
    const p = new Pseudonymizer(maskTerms)
    const masked = p.mask(part.text.slice(0, MAX_CHARS))
    const user = p.mask(buildCutoffUser(part))
    const leaks = Pseudonymizer.leaks(user)
    if (leaks.length) {
      failed.push(`${where}: 개인정보 모양(${leaks.join(', ')})이 남아 보내지 않았습니다`)
      continue
    }
    const schema = z.toJSONSchema(Submit) as Record<string, unknown>
    delete schema.$schema
    const tool: ToolSpec = { name: 'submit_cutoffs', description: '이 쪽에서 읽은 입결 줄을 한 번에 제출합니다.', schema }
    let got: SubmitT | null = null
    let lastErr = ''
    try {
      await provider.run({
        model,
        system: CUTOFF_SYSTEM,
        user,
        tools: [tool],
        maxTurns: 3,
        signal,
        callTool: async (name, raw) => {
          if (name !== 'submit_cutoffs') return { text: '알 수 없는 도구입니다.', isError: true }
          const r = Submit.safeParse(raw)
          if (!r.success) {
            lastErr = r.error.issues[0]?.message ?? '형식 오류'
            return { text: `형식이 맞지 않습니다: ${lastErr}. 다시 제출하세요.`, isError: true }
          }
          got = r.data
          return { text: '받았습니다. 끝내세요.', isError: false }
        }
      })
    } catch (e) {
      if (signal?.aborted) break
      const msg = e instanceof ProviderError || e instanceof Error ? e.message : String(e)
      firstError ??= msg
      failed.push(`${where}: ${msg}`)
      if (e instanceof ProviderError && (e.kind === 'auth' || e.kind === 'rate')) break // 키 오류·한도는 다음 쪽도 같다
      continue
    }
    if (!got) {
      failed.push(`${where}: AI 가 결과를 내지 않았습니다${lastErr ? `(${lastErr})` : ''}`)
      continue
    }
    const docUni = part.docUniversity ? p.mask(part.docUniversity) : null
    const checked = checkAiRows((got as SubmitT).rows, masked, part.docYear, docUni)
    dropped += checked.dropped
    added += saveAiRows(db, part, checked.rows.map((r) => ({ ...r, university: p.unmask(r.university), department: p.unmask(r.department), track: p.unmask(r.track), sourceLabel: p.unmask(r.sourceLabel) })))
    forgetSkipped(part.docId, part.page)
  }
  const done = parts.length - failed.length
  return {
    ok: done > 0 || !failed.length,
    error: done === 0 && firstError ? firstError : undefined,
    added,
    dropped,
    parts: done,
    failed,
    left: Math.max(0, totalSkipped - parts.length)
  }
}

function saveAiRows(db: DatabaseSync, part: SkippedPart, rows: CheckedRow[]): number {
  const keyOf = (r: { year: number; university: string; department: string; track: string }): string => `${r.year}|${r.university}|${r.department}|${r.track}`
  let n = 0
  db.exec('BEGIN')
  try {
    db.prepare("DELETE FROM cutoffs WHERE doc_id = ? AND source_page IS ? AND method = 'ai' AND verified = 0").run(part.docId, part.page)
    const have = new Set((db.prepare('SELECT year, university, department, track FROM cutoffs WHERE doc_id = ?').all(part.docId) as { year: number; university: string; department: string; track: string }[]).map(keyOf))
    const ins = db.prepare("INSERT INTO cutoffs(year, university, department, track, quota, cut50, cut70, doc_id, source_page, verified, method, source_label) VALUES (?,?,?,?,?,?,?,?,?,0,'ai',?)")
    for (const r of rows) {
      if (have.has(keyOf(r))) continue
      have.add(keyOf(r))
      ins.run(r.year, r.university, r.department, r.track, r.quota, r.cut50, r.cut70, part.docId, part.page, r.sourceLabel)
      n++
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return n
}
