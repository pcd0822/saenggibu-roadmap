# 생기부 로드맵 (연구용 시제품)

컨설팅 보고서 PDF를 읽어 학생별 생기부 데이터로 만들고, **진단 → 분석 → 상담 → 콘텐츠**를 한 화면 흐름에서 끝내는 Windows 데스크톱 앱입니다. 담임교사가 진로·진학 상담을 준비하는 시간을 줄이는 것이 목표인 연구용 시제품입니다.

- 학생 데이터는 **이 PC 안에만** 저장합니다. 서버가 없습니다.
- AI 는 쓰지 않아도 됩니다. 가져오기, 성적 계산, 기록 연결도(규칙 분석), 역량 진단, 입결 위치, 상담 일지, PDF·PPTX 내보내기가 모두 AI 없이 동작합니다.
- AI 를 켜면 AI 로 나가는 글은 **언제나 가명 처리**됩니다(끌 수 없음). 보내기 전에 보낼 내용을 미리 볼 수 있습니다.
- 학생의 생기부 문장을 대신 써 주지 않습니다. 탐구 아이디어는 활동 방향 메모이고, 학습지는 학생이 채울 빈칸입니다.

![진단 화면](docs/screenshots/01-students-diagnose.png)

## 설치

1. [릴리스](../../releases)에서 `saenggibu-roadmap-setup-<버전>.exe` 를 내려받아 실행합니다.
2. 전자 서명이 없는 연구용 시제품이라 처음 실행 때 Windows SmartScreen 안내가 뜰 수 있습니다. '추가 정보 → 실행'을 누릅니다.
3. 설치 폴더를 고르고 마치면 바탕 화면에 '생기부 로드맵' 바로 가기가 생깁니다. 검은 명령 창은 뜨지 않습니다.

지울 때는 Windows '설정 → 앱'에서 지웁니다. 학생 자료(앱 데이터 폴더)는 일부러 남겨 두므로, 자료까지 지우려면 먼저 앱의 '설정 → 모든 자료 지우기'를 쓰세요.

## 처음 켤 때

처음 설정 창에서 두 가지를 정합니다. 나중에 '설정'에서 바꿀 수 있습니다.

| 항목 | 설명 |
|---|---|
| 자료 폴더 | 입결, 모집요강, 기재요령, 컨설팅 자료를 넣어 둔 폴더. 앱은 **읽기만** 하고 파일을 바꾸거나 옮기지 않습니다. 시연 모드에서는 '시연용 가상 자료 쓰기'로 지어낸 자료 폴더를 바로 쓸 수 있습니다. 권장 구조는 [reference-template/README.md](reference-template/README.md) |
| 연구용 시연 모드 | 가상 학생 8명을 불러오고 화면에 '가상 데이터' 표시를 붙입니다. 끄면 가상 학생만 지워집니다. |

## 쓰는 순서

| 단계 | 하는 일 | 화면 |
|---|---|---|
| 가져오기 | 컨설팅 PDF 를 끌어다 놓거나 'PDF 가져오기'. 성적표·기록·역량 점수를 읽어 표로 보여 주고, 교사가 확인·고친 뒤 저장. 직접 입력·CSV·붙여넣기도 됨 | [가져오기](docs/screenshots/10-import-basic.png) |
| 1 진단 | 한 장 요약, 학기별 성적 추이, 이수 과목, 영역별 기록 분량·공백 | [진단](docs/screenshots/01-students-diagnose.png) |
| 2 분석 | 기록 연결도(학기 사이 이어진 활동), 3개 역량 진단(교사 판정이 최우선), 과목·성적 맞춤 설계(관련 과목, 탐구 아이디어, 전형별 위치), 학기별 로드맵 | [연결도](docs/screenshots/14-storymap-links.png) · [역량](docs/screenshots/16-competency-edit.png) · [설계](docs/screenshots/19-design.png) · [로드맵](docs/screenshots/21-roadmap.png) |
| 3 상담 | A4 한 장 상담 카드(교사용 PDF)와 상담 일지 | [상담](docs/screenshots/22-counsel.png) |
| 4 콘텐츠 | 학생용 진로·진학 가이드북과 탐구 설계 학습지(PDF·PPTX), 문구 틀 고치기 | [가이드북](docs/screenshots/23-guidebook.png) · [학습지](docs/screenshots/24-worksheet.png) |

'기준 시점'을 바꾸면 그 학기까지의 기록만으로 모든 화면을 다시 계산합니다(예: 2학년 2학기 시점에서 3학년 계획 세우기). 단축키는 Ctrl+1~4(단계), Ctrl+K(학생 검색), ↑↓(학생 이동), Ctrl+L(화면 잠금).

## 입결과 전형 위치

- 자료 폴더의 '입결' 자료에서 표를 뽑아 '확인 전' 상태로 둡니다. 교사가 '자료 폴더 → 입결 확인'에서 원문과 대조해 확인한 줄만 위치 계산에 씁니다.
- 확인하지 않은 입결은 '미확인'으로만 보입니다. 자료에 없는 입결·전형 규정은 추측해 채우지 않습니다.
- 위치(안정·적정·상향·도전)는 코드로 계산하며 기준은 화면에 적혀 있습니다.

## AI 연결(선택)

'설정 → AI 연결'에서 Claude, Gemini, 이 PC 의 로컬 모델(Ollama) 가운데 하나를 고릅니다.

- API 키는 Windows 계정 암호화(safeStorage)로 저장하며 화면에 다시 보이지 않습니다.
- AI 로 나가는 글은 이름·학번·학교명·교사명·연락처·전자우편·주민번호를 토큰으로 바꾼 뒤 보냅니다. '설정'의 가림 낱말에 학교명·교사명을 더할 수 있습니다.
- AI 는 자료 폴더 검색, 기록 연결 분석 보조에 씁니다. AI 가 낸 연결은 원문 인용을 검증해 맞지 않는 것을 버리고, 교사 판정이 언제나 우선합니다.

## 개인정보와 보안

| 장치 | 내용 |
|---|---|
| 로컬 저장 | 앱 데이터 폴더의 SQLite 한 파일. 외부 서버 없음 |
| 실명 | 가져올 때 가린 이름만 화면에 쓰고, 실명은 계정 암호화로 따로 저장 |
| 가명 처리 | AI 호출 때 늘 적용(끌 수 없음) |
| 화면 잠금 | 설정한 시간 동안 입력이 없거나 Ctrl+L. PIN 을 정하면 PIN 으로만 풀림(해시만 저장) |
| 암호 백업 | 자료 전체를 암호를 건 한 파일(.srbak, AES-256-GCM)로. API 키는 넣지 않음 |
| 모두 지우기 | 학생 자료·설정·키를 이 PC 에서 지움(자료 폴더와 내보낸 파일은 그대로) |
| 연구 기록 | 단계별 머문 시간만(학생 정보 없음), CSV 로 저장 |

자세한 한계는 [docs/LIMITATIONS.md](docs/LIMITATIONS.md), 가상 학생으로 따라 해 보는 시나리오는 [docs/SCENARIOS.md](docs/SCENARIOS.md), 상담 운영 절차는 [docs/PROCESS_GUIDELINE.md](docs/PROCESS_GUIDELINE.md), 구조는 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)를 보세요.

## 개발자용

```bash
npm install
npm run dev          # 개발 실행
npm test             # 시험(vitest)
npm run typecheck
npm run check:data   # 커밋 전 학생 정보·비밀키·금지 형식(PDF·엑셀·CSV·한글·PPTX·DB) 검사
npm run shots        # 화면 캡처(가상 데이터, docs/screenshots)
npm run dist         # 윈도 설치 파일(release/)
```

- 저장소에는 실제 학생 정보, 컨설팅 PDF, API 키를 넣지 않습니다. `.gitignore` 와 `check:data` 가 막습니다. 시험과 화면 캡처는 `sample-data/` 의 가상 학생과 가상 PDF 만 씁니다.
- `v*` 태그를 올리면 GitHub Actions 가 시험을 거쳐 설치 파일을 릴리스 초안에 붙입니다(`.github/workflows/release.yml`).
- 화면 디자인 기준과 검토 기록은 [docs/DESIGN.md](docs/DESIGN.md).
