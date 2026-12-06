# 구조

Electron 한 앱 안에 세 층이 있습니다. 화면(renderer)은 파일·DB·네트워크에 직접 닿지 않고, 미리 정한 IPC 통로(preload 의 `window.api`)로만 main 에 부탁합니다.

```
renderer (React 19 + Zustand)      화면, 상태. contextIsolation, nodeIntegration 꺼짐
   │  window.api.*  (preload)
main (Electron 45, Node 24)        DB, 파일, 저장 창, PDF·PPTX, 키, 잠금, 백업
   ├─ core/   순수 계산(시험 대상): 성적, NEIS 바이트, 연결도, 역량, 위치, 탐구 아이디어, 문서 모델
   └─ agent/  자료 폴더 읽기·색인, AI 도구 호출, 가명 처리, 입결 뽑기
```

## 폴더

| 경로 | 내용 |
|---|---|
| `src/core/` | 화면·DB 와 무관한 순수 함수. `summary`(성적·분량), `neis`(바이트), `storyline`(규칙 연결도), `competency`(3축 판정), `position`(전형별 위치), `inquiry`(탐구 아이디어), `careerWords`(진로 낱말 사전), `docModel`·`docHtml`(문서 한 모델 → HTML/PDF) |
| `src/agent/` | `readers`(md·txt·csv·xlsx·docx·pdf·hwpx 읽기), `indexer`·`library`(자료 폴더 색인, FTS5 trigram 검색), `pseudonymize`(가명 처리), `tools`·`agent`(AI 도구 6종: search_docs, read_chunk, list_docs, get_student, query_cutoffs, calc_position), `providers/`(Claude·Gemini·Ollama), `analyzeAi`(AI 연결 분석과 인용 검증), `tables`(입결용 칸 격자 읽기: 엑셀 병합 칸 펼침, PDF 글자 위치로 줄·열 복원), `cutoffs`(격자에서 입결 뽑기: 머리글 위→아래 잇기, 병합 위 칸 전형, 안내 글 속 컷, 열 이름 사전, 못 읽은 쪽 모으기), `cutoffsAi`(못 읽은 쪽 AI 정리와 원문 대조 검증) |
| `src/main/` | `db`(스키마), `*Ipc`(통로), `secrets`(safeStorage 키·실명), `pptx`, `counsel`, `roadmap`, `backup`(암호 백업·PIN·소요 시간), `dataIpc`(복원·지우기), `updater`(새 버전 알림: 깃허브 최신 릴리스 확인, 설치 파일 받기·크기·sha256 대조, 설치 프로그램 실행) |
| `src/renderer/src/` | `screens/`(진단·분석·상담·콘텐츠·자료 폴더·학생 편집), `components/`, `store.ts`, `styles/`(tokens.css 가 디자인 토큰) |
| `src/shared/` | main·renderer 가 함께 쓰는 형(type)과 문서 문구 틀 |
| `sample-data/` | 가상 학생 8명, 가상 자료 폴더(지어낸 입결·요강), 가상 PDF 만드는 스크립트 |
| `scripts/` | `check-data`(커밋 전 검사), `screenshots`, `smoke-packaged`(설치본 연기 시험) |

## 자료 저장(SQLite, `node:sqlite`)

앱 데이터 폴더의 `saenggibu.db` 한 파일입니다.

| 표 | 내용 |
|---|---|
| students, terms, records, record_units, grades, courses | 학생 자료(가린 이름만). 기록은 학기·영역별, 연결도용 조각(record_units)으로 쪼갬 |
| unit_links | 기록 조각 사이 연결(규칙·AI·교사, 교사 > AI > 규칙) |
| competency_assessments | 세부 항목 판정 이력(교사 판정이 최우선, 되돌리기 가능) |
| cutoffs | 자료에서 뽑은 입결. `verified=0` 은 위치 계산에 쓰지 않음. `method`(rule·ai)는 읽은 방법, `source_label` 은 컷으로 읽은 원문 열 이름. 다시 뽑기는 규칙 미확인 줄만 바꾸고 AI 줄·확인한 줄은 둔다 |
| roadmap_items, counseling_logs, deliverables | 학기별 로드맵, 상담 일지, 만든 파일 목록 |
| docs, chunks(+FTS5) | 자료 폴더 색인(원본은 읽기만) |
| settings, meta, process_timings | 설정, 잠금 PIN 해시, 단계별 소요 시간 |

실명과 API 키는 DB 에 넣지 않고 `keys.json` 에 safeStorage(Windows DPAPI)로 암호화해 둡니다.

## 흐름 몇 가지

- **PDF 가져오기**: pdf.js 로 글을 뽑아 성적표·기록·역량 점수를 읽음 → 편집 화면에서 교사 확인 → 저장. 이름은 가져올 때 가림.
- **기준 시점**: 모든 계산 함수가 `asOf`(학기 번호)를 받아 그 학기까지의 자료만 씀.
- **AI 호출**: 보낼 글 → `pseudonymize`(끌 수 없음) → 공급자 → 답의 토큰을 되돌림 → 인용 검증. 토큰 짝은 메모리에만.
- **문서**: `docModel` 이 상담 카드·가이드북·학습지를 블록 목록으로 만들고, 미리보기와 PDF 는 같은 `docHtml` 을 씀(PDF 는 숨은 창에서 `printToPDF`, Pretendard 글꼴을 문서에 심음). PPTX 는 같은 모델을 pptxgenjs 로.
- **복원·모두 지우기**: DB 를 연 채 바꿀 수 없으므로 표시 파일을 남기고 앱을 다시 켬 → `applyPending` 이 DB 를 열기 전에 처리.

## 시험

`npm test`(vitest): 가상 자료로 core 계산, PDF 읽기, 가명 처리, 자료 폴더 색인, 입결 뽑기, 문서 모델, 암호 백업·PIN·복원 처리를 확인합니다. 화면은 `npm run shots`(Playwright 로 빌드본을 띄워 캡처)로, 설치본은 `scripts/smoke-packaged.mjs` 로 확인합니다.
