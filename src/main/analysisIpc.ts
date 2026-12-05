// 분석 IPC: 역량 판정 이력(교사·AI), AI 연결 분석(가명 처리 미리 보기 → 실행 → 검증 → 저장).
import { ipcMain } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import type { Level } from '@core/competency'
import { getSettings, getStudent } from './db'
import { addAssessment, listAssessments, loadAiLinks, saveAiLinks } from './assess'
import { maskTerms, providerFor } from './agentIpc'
import { analyzeWithAi, previewAnalyze } from '../agent/analyzeAi'

const LEVELS: Level[] = ['강점', '보통', '보완']
let running: AbortController | null = null

export function registerAnalysisIpc(db: DatabaseSync): void {
  ipcMain.handle('analysis:get', (_e, studentId: number) => ({ assessments: listAssessments(db, studentId), ai: loadAiLinks(db, studentId) }))

  ipcMain.handle('assess:set', (_e, a: { studentId: number; asOf: number; item: string; level: Level; note?: string; evidenceIds?: number[] }) => {
    if (!LEVELS.includes(a.level)) throw new Error('수준 값이 잘못되었습니다.')
    addAssessment(db, { ...a, source: 'teacher', note: a.note?.slice(0, 300) || null })
    return listAssessments(db, a.studentId)
  })
  ipcMain.handle('assess:revert', (_e, a: { studentId: number; asOf: number; item: string; level: Level }) => {
    addAssessment(db, { ...a, source: 'teacher', revert: true, note: '자동값으로 되돌림' })
    return listAssessments(db, a.studentId)
  })

  ipcMain.handle('analysis:previewAi', (_e, studentId: number, asOf: number) => {
    const d = getStudent(db, studentId, asOf)
    if (!d) return null
    const { model } = providerFor(db)
    return { provider: getSettings(db).aiProvider, model, ...previewAnalyze(d.student.alias, d.student.hopeCareer, asOf, d.records, maskTerms(db)) }
  })

  ipcMain.handle('analysis:runAi', async (_e, studentId: number, asOf: number) => {
    const d = getStudent(db, studentId, asOf)
    if (!d) return { ok: false, error: '학생을 찾지 못했습니다.' }
    if (!d.records.length) return { ok: false, error: '기록이 없습니다.' }
    const { provider, model, error } = providerFor(db)
    if (!provider) return { ok: false, error }
    running?.abort()
    running = new AbortController()
    try {
      const r = await analyzeWithAi({ alias: d.student.alias, hopeCareer: d.student.hopeCareer, asOf, records: d.records, maskTerms: maskTerms(db) }, provider, model, running.signal)
      if (!r.ok) return r
      const texts = new Map(d.records.map((x) => [x.id, { termIndex: x.termIndex, text: x.text }]))
      saveAiLinks(db, studentId, r.links, { at: new Date().toISOString(), asOf, provider: provider.id, model, dropped: r.dropped }, texts)
      for (const i of r.items) addAssessment(db, { studentId, asOf, item: i.item, level: i.level, source: 'ai', evidenceIds: i.evidenceIds, note: i.note })
      return { ok: true, links: r.links.length, items: r.items.length, dropped: r.dropped }
    } finally {
      running = null
    }
  })
  ipcMain.handle('analysis:cancel', () => running?.abort())
}
