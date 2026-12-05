// 상담 카드·가이드북·학습지에 들어갈 재료를 한데 모은다(화면 상태 + DB 의 로드맵·일지·확인한 입결).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApp } from './store'
import { useItemViews } from './screens/Competency'
import { analyzeStory } from '@core/storyline'
import { suggestInquiries } from '@core/inquiry'
import { mergeTemplates } from '@shared/templates'
import type { DocInput } from '@core/docModel'
import type { CutoffRow } from '@core/position'
import type { RoadmapItem } from '../../main/roadmap'
import type { CounselLog } from '../../main/counsel'
import fontUrl from 'pretendard/dist/web/variable/woff2/PretendardVariable.woff2?url'

export const previewFont = (): string => `url(${new URL(fontUrl, location.href).href}) format('woff2')`

export function useDocInput(): { input: DocInput | null; logs: CounselLog[]; setLogs: (l: CounselLog[]) => void; roadmap: RoadmapItem[]; reload: () => void } {
  const { detail, asOf, analysis, settings } = useApp()
  const views = useItemViews()
  const [roadmap, setRoadmap] = useState<RoadmapItem[]>([])
  const [logs, setLogs] = useState<CounselLog[]>([])
  const [cutoffs, setCutoffs] = useState<CutoffRow[]>([])
  const sid = detail?.student.id

  const reload = useCallback(() => {
    if (sid == null) return
    void window.api.listRoadmap(sid).then(setRoadmap)
    void window.api.listLogs(sid).then(setLogs)
    void window.api.listCutoffs({ verifiedOnly: true }).then(setCutoffs)
  }, [sid])
  useEffect(reload, [reload])

  const input = useMemo<DocInput | null>(() => {
    if (!detail) return null
    const recs = detail.records.filter((r) => r.termIndex <= asOf)
    const rule = analyzeStory(recs, detail.student.hopeCareer)
    const ai = analysis?.ai && analysis.ai.meta.asOf === asOf ? analysis.ai.links : null
    return {
      alias: detail.student.alias,
      hopeCareer: detail.student.hopeCareer,
      asOf,
      records: recs,
      grades: detail.grades,
      courses: detail.courses,
      views: views.map((v) => ({ comp: v.comp, item: v.item, final: v.final, reason: v.teacherNote ?? v.reason, by: v.by })),
      links: ai ?? rule.links,
      linkSource: ai ? 'AI' : '규칙',
      isolated: rule.metrics.isolated,
      roadmap,
      ideas: suggestInquiries(detail.records, detail.courses, detail.student.hopeCareer, asOf),
      cutoffs,
      logs,
      templates: mergeTemplates(settings?.docTemplates)
    }
  }, [detail, asOf, analysis, settings, views, roadmap, logs, cutoffs])

  return { input, logs, setLogs, roadmap, reload }
}

export const ipcErr = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
