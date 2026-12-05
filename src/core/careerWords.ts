// 희망 진로별 관련 낱말·관련 과목(규칙 분석용 작은 사전). 사전에 없는 진로는 진로 이름의 낱말만 쓴다.
// 교사가 설정에서 낱말을 더할 수 있게 하는 것은 이후 과제. 이 사전은 '찾기 단서'일 뿐 평가 기준이 아니다.

interface CareerEntry {
  match: RegExp
  words: string[]
  subjects: string[]
  depts: string[] // 입결 표에서 학과를 거를 낱말
}

const DICT: CareerEntry[] = [
  { match: /소프트웨어|개발자|프로그래머|컴퓨터|인공지능|데이터/, words: ['코딩', '프로그램', '프로그래밍', '알고리즘', '앱', '소프트웨어', '코드', '데이터', '정렬', '재귀', '함수', '해시', '자료 구조', '인공지능', '오류', '테스트'], subjects: ['정보', '프로그래밍', '인공지능 수학', '인공지능 기초', '수학Ⅱ', '미적분', '기하', '확률과 통계', '물리학Ⅰ'], depts: ['소프트웨어', '컴퓨터', '인공지능', '정보'] },
  { match: /생명|바이오|의사|의학|약사|간호|보건/, words: ['세포', '유전', '항체', '면역', '백신', '맥박', '감염', '보건', '응급', '건강', '반사', '신경', '병원', '간호', '생명'], subjects: ['생명과학Ⅰ', '생명과학Ⅱ', '화학Ⅰ', '화학Ⅱ', '보건', '확률과 통계'], depts: ['생명', '바이오', '의약', '간호', '의학', '보건'] },
  { match: /환경|기후|에너지/, words: ['하천', '수질', '탁도', '빗물', '환경', 'pH', '측정', '시료', '강수량', '완충', '산성비', '오염'], subjects: ['화학Ⅰ', '화학Ⅱ', '지구과학Ⅰ', '환경', '생명과학Ⅰ', '확률과 통계'], depts: ['환경', '에너지'] },
  { match: /경영|경제|컨설턴트|회계|마케팅|무역/, words: ['경제', '수요', '공급', '가격', '예산', '기업', '매출', '소비자', '회계', '비용', '시장'], subjects: ['경제', '국제 경제', '사회·문화', '확률과 통계', '경제 수학'], depts: ['경영', '경제', '회계', '무역'] },
  { match: /교사|교육|선생님/, words: ['가르', '수업', '학습', '아동', '교육', '활동지', '또래', '설명', '동기', '멘토'], subjects: ['교육학', '심리학', '윤리와 사상', '생활과 윤리', '사회·문화'], depts: ['교육'] },
  { match: /작가|방송|기자|언론|미디어|PD/i, words: ['원고', '대본', '방송', '내레이션', '구성안', '자막', '서술', '시점', '라디오', '글쓰기', '문체', '시청자'], subjects: ['문학', '독서', '언어와 매체', '화법과 작문', '고전 읽기', '미디어 이해'], depts: ['미디어', '커뮤니케이션', '문예', '방송', '신문', '국어국문'] },
  { match: /심리|상담/, words: ['심리', '상담', '감정', '마음', '또래', '스트레스', '공감', '관계'], subjects: ['심리학', '사회·문화', '생활과 윤리', '생명과학Ⅰ', '확률과 통계'], depts: ['심리', '상담'] }
]

export function careerWords(hopeCareer: string): { words: string[]; subjects: string[]; depts: string[] } {
  const own = hopeCareer
    .replace(/\(.*?\)/g, ' ')
    .split(/[\s,·/]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !/^(연구원|전문가|분야|관련)$/.test(w))
  const words = new Set(own)
  const subjects = new Set<string>()
  const depts = new Set<string>(own.map((w) => w.replace(/(사|자|원|가)$/, '')).filter((w) => w.length >= 2))
  for (const e of DICT) {
    if (e.match.test(hopeCareer)) {
      e.words.forEach((w) => words.add(w))
      e.subjects.forEach((s) => subjects.add(s))
      e.depts.forEach((d) => depts.add(d))
    }
  }
  return { words: [...words], subjects: [...subjects], depts: [...depts] }
}
