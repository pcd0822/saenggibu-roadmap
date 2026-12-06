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
  // "2025학년도가나대학교"처럼 붙어 쓴 '학년도'를 대학 이름에 넣지 않게 먼저 떼어 낸다
  const plain = relPath.replace(/\d{4}\s*학년도/g, ' ')
  const name = parts[parts.length - 1].replace(/\d{4}\s*학년도/g, ' ')
  const uni = plain.match(/([가-힣]{2,10}(?:대학교|교육대|과학기술원|과기원))/)?.[1] ?? universityFromName(name) ?? null
  return { kind: kind ?? '기타', year, university: uni, docType: extname(relPath).slice(1).toLowerCase() }
}

/** 파일 이름의 줄임말 대학명을 풀어 쓴다: 가나대 → 가나대학교, 다라교대 → 다라교육대학교, 마바대(제2캠퍼스) → 마바대학교.
 *  '대' 바로 뒤가 끝·공백·괄호·밑줄·숫자일 때만 본다(대장·대조·대비 같은 낱말을 대학으로 잡지 않게). */
export function universityFromName(name: string): string | null {
  const m = name.match(/(?<![가-힣])([가-힣]{2,10}?)(교대|여대|대)(?=$|[\s(_\-.·,)\d[])/)
  if (!m) return null
  return m[2] === '교대' ? m[1] + '교육대학교' : m[2] === '여대' ? m[1] + '여자대학교' : m[1] + '대학교'
}

export const sepRe = sep === '\\' ? /\\/g : /\//g
