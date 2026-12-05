# 생기부 로드맵 (연구용 시제품)

컨설팅 PDF를 읽어 학생별 생기부 데이터로 만들고, **진단 → 분석 → 상담 → 콘텐츠**를 한 화면 흐름에서 끝내는 Windows 데스크톱 앱입니다. 학생 데이터는 사용자 PC 안에만 저장합니다.

> 개발 중(M1 앱 뼈대). 설치 방법, 자료 폴더 지정, AI 연결, 개인정보 처리, 시연 방법은 M7 에서 이 문서에 정리합니다.

## 개발자용 실행
```bash
npm install
npm run dev        # 개발 실행
npm test           # 시험
npm run check:data # 커밋 전 학생 정보·비밀키 검사
```

자료 폴더 예시 구조는 [reference-template/README.md](reference-template/README.md), 화면 디자인 기준은 [docs/DESIGN.md](docs/DESIGN.md)를 보세요.
