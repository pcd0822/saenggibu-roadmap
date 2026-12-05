// 설계·로드맵 IPC: 입결 뽑기·확인, 기재요령 찾아보기, 로드맵 항목.
import { ipcMain } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import { getSettings } from './db'
import { refreshCutoffs, updateCutoff } from '../agent/cutoffs'
import { queryCutoffs, searchDocs } from '../agent/library'
import { addRoadmap, deleteRoadmap, listRoadmap, updateRoadmap, type RoadmapItem } from './roadmap'

export function registerPlanIpc(db: DatabaseSync): void {
  ipcMain.handle('cutoffs:refresh', async () => {
    const root = getSettings(db).referenceFolder
    if (!root) return { added: 0, kept: 0, notes: ['자료 폴더를 먼저 고르세요.'] }
    return refreshCutoffs(db, root)
  })
  ipcMain.handle('cutoffs:list', (_e, f: { university?: string; department?: string; verifiedOnly?: boolean }) => queryCutoffs(db, { ...f, limit: 200 }))
  ipcMain.handle('cutoffs:update', (_e, id: number, patch: Parameters<typeof updateCutoff>[2]) => updateCutoff(db, id, patch))
  ipcMain.handle('cutoffs:verifyMany', (_e, ids: number[], v: boolean) => {
    for (const id of ids) updateCutoff(db, id, { verified: v })
  })

  // 기재요령 자료에서 낱말 찾기. 자료가 없으면 noDocs 로 알려 화면이 '확인 필요'를 띄운다(추측해 채우지 않음)
  ipcMain.handle('plan:checkRules', (_e, words: string[]) => {
    const has = (db.prepare("SELECT COUNT(*) AS n FROM docs WHERE kind = '기재요령' AND included = 1 AND error IS NULL").get() as { n: number }).n > 0
    if (!has) return { noDocs: true, hits: [] }
    const hits = words.slice(0, 6).flatMap((w) => searchDocs(db, w, { kind: '기재요령', limit: 2 }).map((h) => ({ ...h, word: w })))
    const seen = new Set<number>()
    return { noDocs: false, hits: hits.filter((h) => !seen.has(h.chunkId) && seen.add(h.chunkId)) }
  })

  const cap = (): number => getSettings(db).roadmapCapPerTerm
  ipcMain.handle('roadmap:list', (_e, sid: number) => listRoadmap(db, sid))
  ipcMain.handle('roadmap:add', (_e, sid: number, item: Omit<RoadmapItem, 'id' | 'sort'>) => {
    addRoadmap(db, sid, cap(), item)
    return listRoadmap(db, sid)
  })
  ipcMain.handle('roadmap:update', (_e, sid: number, id: number, patch: Partial<RoadmapItem>) => {
    updateRoadmap(db, sid, cap(), id, patch)
    return listRoadmap(db, sid)
  })
  ipcMain.handle('roadmap:delete', (_e, sid: number, id: number) => {
    deleteRoadmap(db, sid, id)
    return listRoadmap(db, sid)
  })
}
