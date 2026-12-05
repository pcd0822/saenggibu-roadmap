# 가상 학생 시나리오

시연 모드의 가상 학생으로 앱을 따라 해 봅니다. 모든 학생·학교·입결은 지어낸 것입니다(`sample-data/`). 그림은 `npm run shots` 로 다시 만들 수 있습니다.

## 1. 학생A — 진로 일관형(생명공학 연구원)

1학년부터 생명과학 쪽 기록이 꾸준한 학생입니다.

1. 시연 모드를 켜고 학생A 를 고릅니다. 진단 화면에서 전교과 평균, 학기별 추이, 영역별 분량을 봅니다.
   ![진단](screenshots/01-students-diagnose.png)
2. 분석 → 기록 연결도. 통합과학 → 생명과학 → 생명과학Ⅱ 로 이어지는 선이 보입니다. 조각을 누르면 오른쪽에 원문과 바이트가 나옵니다.
   ![연결도](screenshots/02-storymap.png)
3. 기준 시점을 '2학년 2학기까지'로 바꾸면 3학년 기록이 빠진 상태로 다시 계산됩니다.
   ![기준 시점](screenshots/03-storymap-asof-2-2.png)
4. 3개 역량 진단에서 PDF 원본 점수(실선)와 앱 판정(점선)을 견주고, 세부 항목의 까닭을 확인합니다.
   ![역량](screenshots/04-competency.png)

## 2. 학생E — 교과 융합형(환경공학 연구원), 교사 판정 고치기

1. 연결도에서 연결선에 마우스를 올리면 그 연결만 진하게 보이고, 누르면 두 원문을 나란히 봅니다.
   ![연결선](screenshots/14-storymap-links.png) ![두 원문](screenshots/15-storymap-link-evidence.png)
   카드를 누르면 그 기록과 바로 이어진 카드만 선명하게 남고 나머지는 흐려집니다. Esc 나 빈 곳을 누르면 풀립니다.
   ![선택 고정](screenshots/15b-storymap-select.png)
2. 역량 진단에서 한 항목의 수준을 바꾸면 까닭 입력 줄이 열립니다. 저장하면 교사 판정으로 남고 이력에서 되돌릴 수 있습니다.
   ![수준 고치기](screenshots/16-competency-edit.png) ![이력](screenshots/17-competency-history.png)

## 3. 학생C — 성적 상승형(소프트웨어 개발자), PDF 가져오기부터 배부까지

1. 'PDF 가져오기'로 가상 컨설팅 PDF 를 엽니다. 기본 정보·기록·성적을 확인하고 희망 진로를 적어 저장합니다.
   ![가져오기](screenshots/10-import-basic.png) ![기록](screenshots/11-import-records.png) ![성적](screenshots/12-import-grades.png)
2. 자료 폴더 → 입결 확인에서 '입결 자료에서 뽑기' 후 컴퓨터 관련 줄만 확인합니다. 나머지는 미확인으로 남습니다.
   ![입결 확인](screenshots/18-cutoff-review.png)
3. 기준 시점 '2학년 2학기까지', 분석 → 과목·성적 맞춤 설계. 관련 과목 이수 여부, 탐구 아이디어, 확인한 입결 기준 위치가 나옵니다(미확인 줄은 '미확인').
   ![설계](screenshots/19-design.png) ![위치](screenshots/20-design-positions.png)
4. 학기별 로드맵에 담을 거리를 담고 끌어서 학기를 옮깁니다.
   ![로드맵](screenshots/21-roadmap.png)
5. 상담: 상담 카드를 PDF 로 저장하고 상담 일지를 씁니다.
   ![상담](screenshots/22-counsel.png)
6. 콘텐츠: 가이드북과 탐구 설계 학습지를 PDF·PPTX 로 저장하고, 문구 틀을 고칩니다.
   ![가이드북](screenshots/23-guidebook.png) ![학습지](screenshots/24-worksheet.png) ![문구](screenshots/25-templates.png)

## 자료 관리

- 설정 → 화면 잠금 PIN, 연구 기록(단계별 소요 시간), 암호 백업과 되살리기, 모든 자료 지우기.
  ![자료 관리](screenshots/26-settings-data.png)
- Ctrl+L 로 잠그면 학생 자료가 가려지고 PIN 으로만 풀립니다.
  ![잠금](screenshots/27-lock.png)
