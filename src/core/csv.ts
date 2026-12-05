// CSV·붙여넣기 해석(코드). 나이스에서 내려받은 성적 CSV 나 엑셀에서 복사한 표(탭 구분)를 읽는다.
import type { Area } from '@shared/types'

export interface CsvGrade {
  termIndex: number
  subject: string
  subjectGroup: string
  credits: number
  rank: number | null
  rawScore: number | null
  mean: number | null
  stdDev: number | null
  achievement: string | null
  enrolled: number | null
}

/** 쉼표·탭 구분 한 줄 나누기(큰따옴표 안 쉼표 허용) */
export function splitRow(line: string): string[] {
  const sep = line.includes('\t') ? '\t' : ','
  const out: string[] = []
  let cur = ''
  let q = false
  for (const ch of line) {
    if (ch === '"') q = !q
    else if (ch === sep && !q) (out.push(cur.trim()), (cur = ''))
    else cur += ch
  }
  out.push(cur.trim())
  return out
}

const COL: Record<string, RegExp> = {
  grade: /^학년$/,
  sem: /^학기$/,
  group: /^교과/,
  subject: /^과목/,
  credits: /^(단위|학점)/,
  raw: /^원점수/,
  mean: /^(과목)?평균/,
  sd: /^표준편차/,
  ach: /^성취도$/,
  enrolled: /^수강자/,
  rank: /^석차등급|^등급$/
}

export function parseGradeCsv(text: string): { grades: CsvGrade[]; errors: string[] } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  const errors: string[] = []
  const hi = lines.findIndex((l) => /학년/.test(l) && /과목/.test(l))
  if (hi < 0) return { grades: [], errors: ['머리 줄(학년, 학기, 과목 …)을 찾지 못했습니다.'] }
  const head = splitRow(lines[hi])
  const idx: Record<string, number> = {}
  for (const [k, re] of Object.entries(COL)) idx[k] = head.findIndex((h) => re.test(h.replace(/\s/g, '')))
  for (const need of ['grade', 'sem', 'subject']) if (idx[need] < 0) errors.push(`'${{ grade: '학년', sem: '학기', subject: '과목' }[need]}' 열이 없습니다.`)
  if (errors.length) return { grades: [], errors }
  const n = (v: string | undefined): number | null => {
    if (v == null || v.trim() === '' || v.trim() === '-') return null
    const x = Number(v.replace(/[^\d.\-]/g, ''))
    return Number.isFinite(x) ? x : null
  }
  const grades: CsvGrade[] = []
  lines.slice(hi + 1).forEach((l, i) => {
    const c = splitRow(l)
    const g = n(c[idx.grade])
    const s = n(c[idx.sem])
    const subject = c[idx.subject]?.trim()
    if (!g || !s || !subject) return
    if (g < 1 || g > 3 || s < 1 || s > 2) return void errors.push(`${hi + i + 2}번째 줄: 학년·학기 값이 잘못되었습니다.`)
    const rank = idx.rank >= 0 ? n(c[idx.rank]) : null
    if (rank != null && (rank < 1 || rank > 9)) return void errors.push(`${hi + i + 2}번째 줄: 석차등급은 1~9 입니다.`)
    grades.push({
      termIndex: (g - 1) * 2 + s,
      subject,
      subjectGroup: (idx.group >= 0 && c[idx.group]) || '기타',
      credits: (idx.credits >= 0 && n(c[idx.credits])) || 0,
      rank,
      rawScore: idx.raw >= 0 ? n(c[idx.raw]) : null,
      mean: idx.mean >= 0 ? n(c[idx.mean]) : null,
      stdDev: idx.sd >= 0 ? n(c[idx.sd]) : null,
      achievement: idx.ach >= 0 ? c[idx.ach] || null : null,
      enrolled: idx.enrolled >= 0 ? n(c[idx.enrolled]) : null
    })
  })
  return { grades, errors }
}

/** 붙여넣은 생기부 글을 기록 단위로 나눈다: 빈 줄마다 하나. 세특은 "과목: 내용" 꼴이면 과목을 떼어 낸다. */
export function splitPasted(text: string, area: Area, termIndex: number): { termIndex: number; area: Area; subject: string | null; text: string }[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .map((p) => {
      const m = area === '교과세특' ? p.match(/^\[?([가-힣A-Za-zⅠⅡ·・ ]{1,15})\]?\s*[:：]\s*(.+)$/) : null
      return { termIndex, area, subject: m ? m[1].trim() : null, text: m ? m[2].trim() : p }
    })
}
