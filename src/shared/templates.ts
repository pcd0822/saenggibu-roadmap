// 문서 틀(교사가 설정에서 고칠 수 있는 머리말·질문). 의존 없는 순수 값이라 shared 에 둔다.

export interface DocTemplates {
  guideIntro: string
  chapterNotes: Record<string, string> // 장 제목 → 머리말
  worksheetQuestions: string[]
  cardFooter: string
  guideFooter: string
}

export const DEFAULT_TEMPLATES: DocTemplates = {
  guideIntro: '이 안내서는 지금까지의 학교생활 기록을 함께 돌아보고, 남은 학기에 무엇을 해 볼지 정리한 것입니다. 정답이 아니라 상담에서 나눈 이야기를 바탕으로 한 출발점입니다.',
  chapterNotes: {
    '나의 생기부 스토리 한눈에 보기': '학기마다 어떤 활동을 했고, 그 활동들이 어떻게 이어졌는지 봅니다.',
    '역량 진단': '학업, 진로, 공동체 세 가지 역량으로 나누어 봅니다. 강점은 살리고 보완점은 남은 학기에 채워 갑니다.',
    '강점과 보완점': '기록에서 잘 드러난 점과 아직 드러나지 않은 점입니다.',
    '학기별 로드맵': '남은 학기에 해 볼 활동입니다. 상담하며 바꾸어도 됩니다.',
    '이수 과목별 탐구 아이디어': '앞으로 들을 과목에서 해 볼 만한 탐구의 방향입니다. 주제와 방법은 스스로 다듬어 보세요.',
    '상담 후 실천 체크리스트': '다음 상담까지 해 볼 일입니다. 마친 것에 표시하세요.',
    '전형별 위치': '담임 선생님이 확인한 입결 자료와 지금까지의 평균 등급을 견준 것입니다. 입결은 해마다 바뀝니다.'
  },
  worksheetQuestions: ['지금까지의 활동 가운데 가장 오래 기억에 남는 것은 무엇이고, 왜 그런가요?', '다음 학기에 가장 먼저 해 볼 일 한 가지는 무엇인가요?', '그 일을 하려면 누구에게 무엇을 물어야 하나요?'],
  cardFooter: '교사용 상담 자료입니다. 학생에게 그대로 배부하지 않습니다. 판정 근거는 앱의 근거 보기에서 원문과 함께 확인하세요.',
  guideFooter: '담임 선생님이 검토해 배부합니다.'
}

/** 저장된 틀과 기본값을 합친다(새로 생긴 장의 머리말도 채워지게) */
export function mergeTemplates(saved: Partial<DocTemplates> | null | undefined): DocTemplates {
  return {
    ...DEFAULT_TEMPLATES,
    ...(saved ?? {}),
    chapterNotes: { ...DEFAULT_TEMPLATES.chapterNotes, ...(saved?.chapterNotes ?? {}) },
    worksheetQuestions: saved?.worksheetQuestions?.length ? saved.worksheetQuestions : DEFAULT_TEMPLATES.worksheetQuestions
  }
}
