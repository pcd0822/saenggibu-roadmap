// 앱 전체가 함께 쓰는 데이터 형식. main(DB)·renderer(화면)·core(계산)가 이 정의를 공유한다.
import type { DocTemplates } from './templates'

/** 생기부 영역. 컨설팅 PDF(생기부ON) 표기를 따른다. */
export const AREAS = ['교과세특', '자율', '동아리', '진로', '행동특성'] as const
export type Area = (typeof AREAS)[number]

export const AREA_LABEL: Record<Area, string> = {
  교과세특: '교과 세특',
  자율: '자율활동',
  동아리: '동아리활동',
  진로: '진로활동',
  행동특성: '행동특성'
}

/** 학년·학기. 학기 순번 termIndex = (grade-1)*2 + semester → 1~6 */
export interface Term {
  grade: 1 | 2 | 3
  semester: 1 | 2
}

export const termIndex = (t: Term): number => (t.grade - 1) * 2 + t.semester
export const termFromIndex = (i: number): Term => ({
  grade: (Math.ceil(i / 2) as 1 | 2 | 3),
  semester: (i % 2 === 1 ? 1 : 2) as 1 | 2
})
export const termLabel = (i: number): string => {
  const t = termFromIndex(i)
  return `${t.grade}학년 ${t.semester}학기`
}
export const ALL_TERMS = [1, 2, 3, 4, 5, 6] as const

export type Curriculum = '2015' | '2022'

export interface StudentSummary {
  id: number
  alias: string // 가명(학생A 등) — 화면 표시용 이름
  hopeCareer: string
  curriculum: Curriculum
  isVirtual: boolean
  profileType: string | null // 가상 학생 유형(진로 일관형 등)
  lastTermIndex: number // 기록이 있는 마지막 학기
}

export interface RecordRow {
  id: number
  studentId: number
  termIndex: number
  area: Area
  subject: string | null // 교과 세특일 때 과목명
  text: string
  sourceRef: string | null // 원문 위치(예: "PDF 27쪽")
}

export interface GradeRow {
  id: number
  studentId: number
  termIndex: number
  subject: string
  subjectGroup: string // 국어·수학·영어·사회·과학 등
  credits: number
  rank: number | null // 석차등급
  rawScore: number | null
  mean: number | null
  stdDev: number | null
  achievement: string | null
}

export interface CourseRow {
  id: number
  studentId: number
  subject: string
  termIndex: number
  status: '이수' | '이수예정'
}

/** 컨설팅 PDF가 이미 제시한 진단. 앱의 분석과 섞지 않고 따로 보관한다. */
export interface OriginalDiagnosis {
  academic: number | null // 역량별 100점 만점(리포트 표기 그대로, 소수 둘째 자리). 세 점수의 합이 300점 만점 총점
  career: number | null
  community: number | null
  type: string | null
  sourceRef: string | null
}

export interface StudentDetail {
  student: StudentSummary
  asOf: number
  records: RecordRow[]
  grades: GradeRow[]
  courses: CourseRow[]
  original: OriginalDiagnosis | null
}

export type Step = 'diagnose' | 'analyze' | 'counsel' | 'content'
export const STEPS: { key: Step; label: string }[] = [
  { key: 'diagnose', label: '진단' },
  { key: 'analyze', label: '분석' },
  { key: 'counsel', label: '상담' },
  { key: 'content', label: '콘텐츠' }
]

export interface Settings {
  referenceFolder: string | null
  demoMode: boolean
  gradeScale: 9 | 5
  roadmapCapPerTerm: number
  lockMinutes: number // 0 이면 잠금 안 함
  showSendPreview: boolean
  onboarded: boolean
  aiProvider: AiProvider
  aiModel: string // 비우면 공급자 기본값
  ollamaUrl: string
  maskWords: string[] // 가명 처리에 더할 낱말(학교명·교사명 등). 로컬에만 저장
  docTemplates: Partial<DocTemplates> | null // 가이드북·학습지·상담 카드 문구(비우면 기본값)
  checkUpdates: boolean // 켤 때 깃허브에서 새 버전 번호만 확인
}

export type AiProvider = 'none' | 'claude' | 'gemini' | 'ollama'
export const AI_MODELS: Record<Exclude<AiProvider, 'none'>, string[]> = {
  claude: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  gemini: ['gemini-2.5-pro', 'gemini-2.5-flash'],
  ollama: ['qwen3:8b', 'llama3.1:8b']
}

export const DEFAULT_SETTINGS: Settings = {
  referenceFolder: null,
  demoMode: true,
  gradeScale: 9,
  roadmapCapPerTerm: 4,
  lockMinutes: 0,
  showSendPreview: true,
  onboarded: false,
  aiProvider: 'none',
  aiModel: '',
  ollamaUrl: 'http://127.0.0.1:11434', // 포트 번호 — check-data: 허용
  maskWords: [],
  docTemplates: null,
  checkUpdates: true
}

/** 근거 보기 패널에 띄울 항목 */
export interface Evidence {
  title: string
  body: string
  source: string | null
  kind: 'record' | 'doc' | 'note' | 'link'
  /** 연결·판정처럼 기록 여러 건을 함께 보일 때 */
  parts?: { title: string; body: string; source: string | null }[]
}

// ---------- 자료 폴더(M2) ----------
export const DOC_KINDS = ['입결', '전형', '평가기준', '기재요령', '기타'] as const
export type DocKind = (typeof DOC_KINDS)[number]

export interface DocRow {
  id: number
  relPath: string
  kind: DocKind
  year: number | null
  university: string | null
  docType: string // 파일 형식(pdf·xlsx 등)
  included: boolean
  chunks: number
  pages: number
  indexedAt: string | null
  error: string | null
}

export interface SearchHit {
  chunkId: number
  docId: number
  relPath: string
  page: string | null
  snippet: string
  kind: DocKind
  year: number | null
}

export interface IndexProgress {
  running: boolean
  done: number
  total: number
  current: string | null
  added: number
  updated: number
  removed: number
  failed: number
}

/** AI 답에 붙는 근거. 파일명·쪽 또는 학생 기록 위치 */
export interface SourceRef {
  label: string // "2027_전형분석.pdf 12쪽" 등
  chunkId?: number
  recordId?: number
}

export interface ToolTrace {
  tool: string
  input: string // 가명 처리된 입력 요약
  summary: string // 결과 요약(건수 등)
}

export interface AgentAnswer {
  ok: boolean
  text: string // 가명을 되돌린 답
  sources: SourceRef[]
  trace: ToolTrace[]
  error?: string
  notFound: boolean // 자료에서 근거를 하나도 읽지 못함
}

export interface SendPreview {
  provider: AiProvider
  model: string
  system: string
  user: string // 가명 처리 뒤 실제로 나갈 글
  replaced: { token: string; kind: string }[] // 원문은 보이지 않고 종류만
}
