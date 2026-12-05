// 가명 처리. AI 로 나가는 모든 글은 이 함수를 거친다 — 설정으로 끌 수 없다.
// 이름·학번·학교명·교사명·연락처를 토큰으로 바꾸고, 답이 돌아오면 토큰을 원래 말로 되돌린다.
// 원래 말과 토큰의 짝은 메모리에만 있고 저장하거나 기록하지 않는다.

export type MaskKind = '이름' | '학번' | '학교' | '교사' | '연락처' | '전자우편' | '주민번호' | '기타'

export interface MaskTerm {
  text: string
  kind: MaskKind
}

const PATTERNS: { re: RegExp; kind: MaskKind }[] = [
  { re: /\d{6}\s?-\s?[1-4]\d{6}/g, kind: '주민번호' },
  { re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, kind: '전자우편' },
  { re: /01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g, kind: '연락처' },
  { re: /0\d{1,2}[-.)\s]\d{3,4}[-.\s]\d{4}/g, kind: '연락처' },
  { re: /(?<!\d)[1-3]\d{4}(?!\d)/g, kind: '학번' }, // 다섯 자리 학번(학년·반·번호)
  { re: /[가-힣]{2,12}(?:고등학교|여자고등학교|중학교|고교)/g, kind: '학교' }, // 규칙 — check-data: 허용
  { re: /[가-힣]{2,4}(?=\s?(?:선생님|교사|담임|교감|교장))/g, kind: '교사' }
]

const TOKEN_PREFIX: Record<MaskKind, string> = {
  이름: '학생', 학번: '학번', 학교: '학교', 교사: '교사', 연락처: '연락처', 전자우편: '메일', 주민번호: '주민번호', 기타: '가림'
}

export class Pseudonymizer {
  private forward = new Map<string, string>() // 원문 → 토큰
  private backward = new Map<string, string>() // 토큰 → 원문
  private counters = new Map<MaskKind, number>()
  private terms: MaskTerm[]

  /** terms: 반드시 가릴 낱말(학생 실명, 설정의 학교명·교사명 등) */
  constructor(terms: MaskTerm[] = []) {
    // 긴 낱말부터 바꿔야 "김가나다"가 "김가"보다 먼저 잡힌다
    this.terms = terms.filter((t) => t.text.trim().length >= 2).sort((a, b) => b.text.length - a.text.length)
  }

  private tokenFor(text: string, kind: MaskKind): string {
    const had = this.forward.get(text)
    if (had) return had
    const n = (this.counters.get(kind) ?? 0) + 1
    this.counters.set(kind, n)
    const token = `[${TOKEN_PREFIX[kind]}${n}]`
    this.forward.set(text, token)
    this.backward.set(token, text)
    return token
  }

  mask(input: string): string {
    let s = input
    for (const t of this.terms) {
      if (s.includes(t.text)) s = s.split(t.text).join(this.tokenFor(t.text, t.kind))
    }
    for (const { re, kind } of PATTERNS) {
      s = s.replace(re, (m) => (/^\[.+\d\]$/.test(m) ? m : this.tokenFor(m, kind)))
    }
    return s
  }

  /** 객체 안의 모든 문자열을 가린다(도구 결과 JSON 용) */
  maskDeep<T>(v: T): T {
    if (typeof v === 'string') return this.mask(v) as T
    if (Array.isArray(v)) return v.map((x) => this.maskDeep(x)) as T
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {}
      for (const [k, x] of Object.entries(v)) o[k] = this.maskDeep(x)
      return o as T
    }
    return v
  }

  unmask(output: string): string {
    return output.replace(/\[[가-힣A-Za-z]+\d+\]/g, (tok) => this.backward.get(tok) ?? tok)
  }

  /** 미리 보기용: 어떤 종류가 몇 개 가려졌는지(원문은 보이지 않는다) */
  replaced(): { token: string; kind: string }[] {
    return [...this.backward.keys()].map((token) => ({ token, kind: token.replace(/^\[|\d+\]$/g, '') }))
  }

  /** 가린 뒤에도 남은 개인정보 모양이 있는지 마지막으로 확인한다 */
  static leaks(text: string): string[] {
    const found: string[] = []
    for (const { re, kind } of PATTERNS) {
      re.lastIndex = 0
      if (kind !== '교사' && re.test(text)) found.push(kind)
      re.lastIndex = 0
    }
    return found
  }
}
