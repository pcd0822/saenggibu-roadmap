// 커밋 전 검사: 저장소에 올라갈 파일에 학생 정보·비밀키로 보이는 것이 섞였는지 본다.
// 사용: node scripts/check-no-student-data.mjs   (GitHub Actions 에서도 같은 명령을 돌린다)
// 걸리면 종료 코드 1. 파일 이름과 줄 번호만 출력하고, 걸린 내용 자체는 출력하지 않는다.
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)

const BLOCKED_EXT = /\.(pdf|xlsx?|xlsm|csv|hwpx?|docx|db|sqlite3?|srbak|pptx?)$/i
const ALLOW_FILE = new Set(['scripts/check-no-student-data.mjs'])

const RULES = [
  { name: '학번 모양(학년·반·번호 5자리)', re: /(?<![\d.])[1-3](?:0[1-9]|1[0-5])(?:0[1-9]|[1-3]\d|40)(?![\d.%])/g, only: /\.(json|md|ts|tsx)$/ },
  { name: '가려진 실명(김** 꼴)', re: /(?<![가-힣*])[가-힣]\*\*(?![*가-힣])/g },
  { name: '실명 표기 칸', re: /(?:성명|학생\s*이름|이름)\s*[:：]\s*[가-힣]{2,4}(?![가-힣])/g },
  { name: '학교명', re: /[가-힣]{2,10}(?:여자|남자)?(?:고등학교|고교)(?![가-힣])/g },
  { name: '전화번호', re: /01[016789]-?\d{3,4}-?\d{4}/g },
  { name: 'Anthropic 키', re: /sk-ant-[A-Za-z0-9_-]{10,}/g },
  { name: 'Google 키', re: /AIza[0-9A-Za-z_-]{30,}/g },
  { name: 'OpenAI 키', re: /sk-[A-Za-z0-9]{32,}/g }
]
// 일반 낱말로 쓰이는 학교 유형 이름은 허용
const SCHOOL_TYPES = new Set(['일반', '특성화', '자율형사립', '자율형공립', '과학', '외국어', '국제', '예술', '체육', '마이스터', '영재'])

let bad = 0
for (const f of files) {
  if (f.startsWith('node_modules/')) continue
  if (BLOCKED_EXT.test(f)) {
    console.error(`막힌 형식: ${f}`)
    bad++
    continue
  }
  if (ALLOW_FILE.has(f) || !/\.(json|md|ts|tsx|js|mjs|cjs|css|html|txt|ya?ml)$/i.test(f)) continue
  if (statSync(f).size > 2_000_000) continue
  const lines = readFileSync(f, 'utf8').split(/\r?\n/)
  lines.forEach((line, i) => {
    // 규칙 자체(정규식)·포트 번호처럼 학생 정보가 아님이 분명한 줄은 끝에 'check-data: 허용' 주석을 단다
    if (line.includes('check-data: 허용')) return
    for (const r of RULES) {
      if (r.only && !r.only.test(f)) continue
      for (const m of line.matchAll(r.re)) {
        if (r.name === '학교명' && SCHOOL_TYPES.has(m[0].replace(/(?:여자|남자)?(?:고등학교|고교)$/, ''))) continue
        console.error(`${r.name}: ${f}:${i + 1}`)
        bad++
      }
    }
  })
}

if (bad) {
  console.error(`\n학생 정보나 비밀키로 보이는 항목 ${bad}건. 커밋하지 말고 확인하세요.`)
  process.exit(1)
}
console.log(`검사 통과: 파일 ${files.length}개`)
