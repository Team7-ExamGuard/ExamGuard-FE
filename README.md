# ExamGuard-FE

온라인 시험 응시·감독 시스템 ExamGuard의 프론트엔드 (React, Vite)

## 실행

```bash
npm install
cp .env.example .env   # 처음 한 번
npm run dev    # http://localhost:3000 (npm start도 같음)
npm test       # Vitest (한 번 실행), npm run test:watch는 감시 모드
npm run lint
npm run build  # dist/ 에 결과물
```

## 환경 변수 (.env)

`.env`는 git에 올리지 않습니다. Vite는 `VITE_`로 시작하는 변수만 코드에서 읽을 수 있고, 값이 빌드할 때 결과물에 들어갑니다. 항목이 바뀌면 `.env.example`도 같이 수정하세요.

| 이름 | 설명 |
| --- | --- |
| `VITE_USE_MOCK` | `true`면 백엔드 없이 `src/api/mock` 응답 사용 |
| `API_PROXY_TARGET` | 개발 서버가 `/api` 요청을 넘길 백엔드 주소 (기본값 `http://localhost:8080`) |

## 백엔드 연결 (프록시)

화면은 항상 같은 주소의 `/api`로 요청합니다. 개발 중에는 Vite 개발 서버가 `/api` 요청을 백엔드로 넘겨서 CORS 설정이 필요 없습니다. 배포 환경에서는 Nginx·Gateway가 같은 역할을 합니다.

```
브라우저 → localhost:3000/api/... → (Vite 프록시) → localhost:8080/api/...
```

1. 백엔드 실행 (ExamGuard-BE에서 `docker compose --profile app up -d --build` 또는 IntelliJ 실행)
2. `.env`에서 `VITE_USE_MOCK=false`
3. `npm run dev` 후 http://localhost:3000 접속

`VITE_API_BASE_URL`은 비워 두세요. 다른 주소를 넣으면 브라우저가 백엔드로 직접 요청해서 CORS에 막히고, 서버 시각 보정에 쓰는 `Date` 헤더도 읽을 수 없습니다.

## mock 서버

API 명세는 백엔드 Swagger(로컬: `http://localhost:8080/swagger-ui/index.html`)에서 확인합니다. 데이터는 localStorage(`mock-db`)에 저장돼 새로고침해도 유지됩니다.

- 계정 (비밀번호 모두 `1234`): `student1`, `student2`, `student3`, `admin`
- 시험 코드: `OPEN01` 진행 중, `WAIT01` 3분 뒤 시작, `DONE01` 종료
- 초기화: 브라우저 콘솔에서 `resetMockDb()` (예시 시험 시각도 현재 기준으로 다시 만들어짐)

## 구조

```
src/
├─ api/          # API 호출 (client.js 공통 래퍼, mock/ 가짜 서버)
├─ components/   # 공용 컴포넌트
├─ pages/        # 로그인, student/ 4개, admin/ 3개 화면
└─ utils/        # localStorage, 시간 포맷
```
