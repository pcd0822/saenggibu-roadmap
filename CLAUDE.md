# CLAUDE.md — 생기부 로드맵 (saenggibu-roadmap)

연구용 시제품. 컨설팅 PDF(생기부ON 리포트)를 학생별 생기부 데이터로 만들고, 학생 한 명 기준으로 **진단 → 분석 → 상담 → 콘텐츠**를 한 흐름에서 끝내는 Windows 데스크톱 앱. 연구 보고서의 근거 자료가 되므로 설계 의도가 분명하고, 시연되고, 설명할 수 있는 것이 우선이다.

## 실행 명령
| 할 일 | 명령 |
|---|---|
| 개발 실행 | `npm run dev` |
| 빌드 | `npm run build` (결과 `out/`) |
| 시험 | `npm test` (Vitest — 계산·DB·기준 시점) |
| 형식 검사 | `npm run typecheck` |
| 화면 캡처 | `npm run build && npm run shots` → `docs/screenshots/` (가상 데이터, 임시 앱 데이터 폴더) |
| 학생 정보 검사 | `npm run check:data` — 커밋 전에 반드시. 걸리면 커밋하지 않는다 |

## 구조
- `src/main` 앱 본체: 창, 로컬 DB(`db.ts`), IPC. 학생 데이터는 앱 데이터 폴더의 `saenggibu.db` 한 파일.
- `src/preload` 화면에 여는 좁은 API(`window.api`). Node·파일 접근은 열지 않는다.
- `src/renderer` 화면(React + Zustand). 토큰 `styles/tokens.css`, 디자인 정본 `docs/DESIGN.md`.
- `src/shared` 공통 형식(`types.ts`). `src/core` 코드로 계산하는 것(성적·바이트·기준 시점·이후 입결·연결 지표).
- `src/agent` 자료 폴더 에이전트(M2). `templates/` 가이드북·학습지 틀(M6).
- `sample-data/` 가상 학생. `reference-template/` 자료 폴더 빈 구조 예시. `docs/` 설계·연구 근거.

## 원칙
1. **계산은 코드로.** 성적 평균, 입결 비교, 점수, 통계는 `src/core`. AI 는 문장 이해·분류·요약·제안 문장에만.
2. **모든 AI 판단에 근거**(원문 위치 또는 자료 파일명·쪽). 못 찾으면 "자료에서 확인되지 않음". 지어내지 않는다.
3. **입결·전형 규정·기재 가능 여부는 자료 폴더에서 확인된 것만.** 아니면 "확인 필요" 또는 "미확인".
4. **기준 시점 필터**: 학기가 있는 조회는 `db.ts` 함수만 쓰고 `asOf` 를 받는다. 기준 시점 뒤 기록은 분석·로드맵에 들어가지 않는다.
5. 컨설팅 PDF가 제시한 진단은 "원본 진단"으로 따로 두고 앱 분석과 섞지 않는다.
6. AI 없이 되는 기능(가져오기, 성적·입결 계산, 검색, 상담 일지, 내보내기)은 API 키 없이 동작해야 한다.
7. 화면 문구는 쉬운 말, 합니다체. 기술 용어는 처음 쓸 때 한 줄로 풀어 쓴다.

## 개인정보·보안 (연구 보고서 중요 항목)
- 저장은 전부 로컬 SQLite(`node:sqlite`). 클라우드 동기화 없음.
- AI 호출 전 이름·학번·학교명·교사명·연락처를 가명 토큰(학생A 등)으로 바꾸고 답에서 되돌린다. 이 변환은 끌 수 없다.
- API 키는 Electron `safeStorage` 로 암호화. 코드·설정 파일·로그에 남기지 않는다.
- 자료 폴더는 **읽기만**. 원본 파일을 수정·이동·삭제하지 않는다.
- 단계별 소요 시간 기록(`process_timings`)에는 학생 식별 정보를 넣지 않는다.

## 금지
- 실제 학생 정보, 컨설팅 PDF, 학생 이름이 든 파일, 개인 API 키를 저장소·로그·화면 캡처에 넣지 않는다(`.gitignore` 가 PDF·엑셀·CSV·한글·워드·DB 를 막고, `check:data` 가 내용을 검사한다). 캡처는 가상 데이터로만.
- 학생의 생기부 문장을 대신 써 주는 기능을 만들지 않는다. "교사가 기록할 때 참고할 방향 메모"까지만.
- 승인 없이 다음 마일스톤으로 넘어가지 않는다. 마일스톤마다 커밋 + 한 문단 보고.
- `reference-manifest.md`(개발 PC 볼트 경로)는 커밋하지 않는다.

## 기술 메모
- DB 는 `better-sqlite3` 대신 Node 내장 `node:sqlite` 를 쓴다(2026-12-05). Electron 45 의 Node 24 와 시스템 Node 모두에서 FTS5 trigram(세 글자 단위 검색)이 되고, 네이티브 빌드가 필요 없어 Windows 설치 파일·CI 가 단순해진다.
- `package.json` 에 `"type": "module"` 을 넣지 않는다(electron-vite 가 main·preload 를 CommonJS 로 내야 sandbox preload 가 동작).
- 긴 치환을 셸 heredoc 으로 넘기면 역슬래시가 사라진다. 정규식이 든 수정은 편집 도구로.
- 커밋 메시지는 한국어로 짧게.
- 자료 폴더 에이전트(`src/agent`): 읽기 `readers.ts`(md·txt·csv·xlsx·docx·pdf·hwpx, 무거운 부품은 동적 import) → 색인 `indexer.ts`(해시 증분, 폴더 감시 2초) → 검색 `library.ts`(세 글자 이상 FTS5, 두 글자 LIKE) → 도구 `tools.ts`(zod 검사) → 흐름 `agent.ts`(가명 처리 보장) → 공급자 `providers/`(Claude 공식 SDK·Gemini·Ollama 로컬 HTTP).
- Claude 기본 모델은 `claude-opus-5-5`, 거절 대비 `fallbacks: 'default'`(Opus·Sonnet 만). 키는 `src/main/secrets.ts`(safeStorage)만 다룬다.
- `check:data` 가 학생 정보가 아닌 줄(정규식 규칙, 포트 번호)을 잡으면 그 줄 끝에 `check-data: 허용` 주석을 단다. 시험 데이터의 학번·전화는 문자열을 이어 붙여 만든다.
