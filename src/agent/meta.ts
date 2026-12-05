// 파일 경로로 자료의 유형·연도·대학을 짐작한다. 짐작은 자료 관리 화면에서 교사가 고칠 수 있다.
import { extname, sep } from 'node:path'
import type { DocKind } from '@shared/types'

const KIND_RULES: [RegExp, DocKind][] = [
  [/기재\s*요령|기재요령|미반영|기재\s*가능/, '기재요령'],
  [/입결|입시\s*결과|합격\s*선|컷|_입결DB/, '입결'],
  [/평가\s*기준|평가\s*요소|서류\s*평가|학종\s*평가|소견/, '평가기준'],
  [/전형|모집\s*요강|요강|시행\s*계획/, '전형']
]

const FOLDER_KIND: Record<string, DocKind> = {
  '01': '입결',
  '02': '전형',
  '03': '기재요령',
  '04': '평가기준',
  '05': '기타'
}

export interface InferredMeta {
  kind: DocKind
  year: number | null
  university: string | null
  docType: string
}

export function inferMeta(relPath: string): InferredMeta {
  const parts = relPath.split(/[\\/]/)
  const top = parts.length > 1 ? parts[0] : ''
  let kind: DocKind | undefined = FOLDER_KIND[top.slice(0, 2)]
  if (!kind) kind = KIND_RULES.find(([re]) => re.test(relPath))?.[1]
  const years = [...relPath.matchAll(/(?<!\d)(20[1-3]\d)(?!\d)/g)].map((m) => Number(m[1]))
  const year = years.length ? Math.max(...years) : null
  const uni = relPath.match(/([가-힣]{2,10}(?:대학교|교육대|과학기술원|과기원))/)?.[1] ?? null
  return { kind: kind ?? '기타', year, university: uni, docType: extname(relPath).slice(1).toLowerCase() }
}

export const sepRe = sep === '\\' ? /\\/g : /\//g
