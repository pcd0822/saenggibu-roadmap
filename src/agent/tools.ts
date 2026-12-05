// 자료 폴더 에이전트가 쓰는 도구. 입력은 zod 로 검사하고, 결과는 짧은 JSON 글로 돌려준다.
// 결과에는 항상 근거 위치(파일명·쪽 또는 기록 번호)를 넣는다.
import { z } from 'zod'
import type { DatabaseSync } from 'node:sqlite'
import { DOC_KINDS, termLabel, type SourceRef } from '@shared/types'
import { overallAverage } from '@core/summary'
import { calcPosition } from '@core/position'
import { getStudent } from '../main/db'
import { listDocs, queryCutoffs, readChunk, searchDocs } from './library'
import type { ToolSpec } from './providers/types'

export interface ToolContext {
  db: DatabaseSync
  studentId: number | null
  asOf: number
  /** 읽은 근거를 모은다 — 답에 출처로 붙는다 */
  cite: (s: SourceRef) => void
}

interface ToolDef<S extends z.ZodType> {
  name: string
  description: string
  input: S
  run: (ctx: ToolContext, input: z.infer<S>) => unknown
}

const def = <S extends z.ZodType>(d: ToolDef<S>): ToolDef<S> => d

const kindEnum = z.enum(DOC_KINDS)

export const TOOLS = [
  def({
    name: 'search_docs',
    description:
      '자료 폴더(입결·전형·평가기준·기재요령)에서 낱말로 찾는다. 두 글자 이상 낱말을 띄어 써서 넣는다. 결과의 chunk_id 로 read_chunk 를 불러 원문을 읽은 뒤에만 답에 쓴다.',
    input: z.object({
      query: z.string().min(2).max(100).describe('찾을 낱말들. 예: "연세대 활동우수형 서류"'),
      kind: kindEnum.optional().describe('자료 유형으로 좁히기'),
      year: z.number().int().min(2015).max(2035).optional(),
      university: z.string().max(30).optional(),
      limit: z.number().int().min(1).max(20).optional()
    }),
    run: (ctx, i) =>
      searchDocs(ctx.db, i.query, i) .map((h) => ({ chunk_id: h.chunkId, file: h.relPath, page: h.page, kind: h.kind, year: h.year, snippet: h.snippet }))
  }),
  def({
    name: 'read_chunk',
    description: '검색 결과 조각의 원문 전체를 읽는다. 앞뒤 조각 번호(prev/next)도 준다. 답의 근거는 여기서 읽은 글이어야 한다.',
    input: z.object({ chunk_id: z.number().int().positive() }),
    run: (ctx, i) => {
      const c = readChunk(ctx.db, i.chunk_id)
      if (!c) return { error: '없는 조각이거나 제외된 자료입니다.' }
      ctx.cite({ label: `${c.relPath}${c.page ? ' ' + c.page : ''}`, chunkId: c.chunkId })
      return { file: c.relPath, page: c.page, text: c.body, prev: c.prev, next: c.next }
    }
  }),
  def({
    name: 'list_docs',
    description: '자료 폴더에 어떤 자료가 있는지 목록을 본다(유형·연도·대학).',
    input: z.object({ kind: kindEnum.optional(), year: z.number().int().optional() }),
    run: (ctx, i) =>
      listDocs(ctx.db)
        .filter((d) => d.included && !d.error && (!i.kind || d.kind === i.kind) && (!i.year || d.year === i.year))
        .slice(0, 80)
        .map((d) => ({ file: d.relPath, kind: d.kind, year: d.year, university: d.university }))
  }),
  def({
    name: 'get_student',
    description: '지금 보고 있는 학생의 기준 시점까지 기록·성적을 본다. 기준 시점 뒤 학기는 볼 수 없다.',
    input: z.object({ areas: z.array(z.string()).optional().describe('영역으로 좁히기: 교과세특·자율·동아리·진로·행동특성') }),
    run: (ctx, i) => {
      if (ctx.studentId == null) return { error: '선택한 학생이 없습니다.' }
      const d = getStudent(ctx.db, ctx.studentId, ctx.asOf)
      if (!d) return { error: '학생을 찾지 못했습니다.' }
      const recs = d.records.filter((r) => !i.areas?.length || i.areas.includes(r.area))
      for (const r of recs.slice(0, 40)) ctx.cite({ label: `${termLabel(r.termIndex)} ${r.area}${r.subject ? '(' + r.subject + ')' : ''}`, recordId: r.id })
      return {
        student: d.student.alias,
        hope_career: d.student.hopeCareer,
        as_of: termLabel(d.asOf),
        average_all: overallAverage(d.grades, d.asOf),
        records: recs.slice(0, 40).map((r) => ({ record_id: r.id, term: termLabel(r.termIndex), area: r.area, subject: r.subject, text: r.text }))
      }
    }
  }),
  def({
    name: 'query_cutoffs',
    description: '입결 표(교사가 확인한 값만 verified=true)를 찾는다. verified=false 값은 "미확인"이라고 밝혀야 한다.',
    input: z.object({
      university: z.string().max(30).optional(),
      department: z.string().max(40).optional(),
      track: z.string().max(30).optional(),
      year: z.number().int().optional()
    }),
    run: (ctx, i) => {
      const rows = queryCutoffs(ctx.db, { ...i, limit: 40 })
      for (const r of rows) if (r.source) ctx.cite({ label: r.source })
      return rows
    }
  }),
  def({
    name: 'calc_position',
    description: '학생 평균 등급과 입결을 코드로 비교해 안정·적정·상향·도전·미확인을 낸다. 띠는 이 도구 결과만 쓴다(직접 판단하지 않는다).',
    input: z.object({ cutoff_ids: z.array(z.number().int()).min(1).max(30) }),
    run: (ctx, i) => {
      if (ctx.studentId == null) return { error: '선택한 학생이 없습니다.' }
      const d = getStudent(ctx.db, ctx.studentId, ctx.asOf)
      const avg = d ? overallAverage(d.grades, d.asOf) : null
      const all = queryCutoffs(ctx.db, { limit: 200 })
      return i.cutoff_ids.map((id) => {
        const c = all.find((x) => x.id === id)
        return c ? { ...calcPosition(avg, c), university: c.university, department: c.department, track: c.track } : { cutoffId: id, error: '없는 입결 번호' }
      })
    }
  })
]

export function toolSpecs(): ToolSpec[] {
  return TOOLS.map((t) => {
    const schema = z.toJSONSchema(t.input) as Record<string, unknown>
    delete schema.$schema
    return { name: t.name, description: t.description, schema }
  })
}

/** 도구 실행: 입력 검사 → 실행 → JSON 글. 오류도 글로 돌려 AI 가 고쳐 부르게 한다. */
export function runTool(ctx: ToolContext, name: string, raw: unknown): { text: string; isError: boolean; summary: string } {
  const t = TOOLS.find((x) => x.name === name)
  if (!t) return { text: `없는 도구: ${name}`, isError: true, summary: '없는 도구' }
  const parsed = t.input.safeParse(raw ?? {})
  if (!parsed.success) return { text: '입력 형식 오류: ' + parsed.error.issues.map((x) => `${x.path.join('.')} ${x.message}`).join('; '), isError: true, summary: '입력 오류' }
  try {
    const out = (t.run as (c: ToolContext, i: unknown) => unknown)(ctx, parsed.data)
    const n = Array.isArray(out) ? `${out.length}건` : out && typeof out === 'object' && 'error' in out ? '없음' : '1건'
    return { text: JSON.stringify(out), isError: false, summary: n }
  } catch (e) {
    return { text: '도구 실행 오류: ' + (e instanceof Error ? e.message : String(e)), isError: true, summary: '오류' }
  }
}
