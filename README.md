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

## Docker로 실행

이미지는 Vite 빌드 결과를 Nginx(non-root, 8080 포트)로 서빙하고, `/api` 요청은 백엔드로 넘깁니다. 빌드할 때 `VITE_USE_MOCK=false`로 고정되므로 항상 실제 백엔드를 씁니다.

1. 백엔드 실행 (ExamGuard-BE에서 `docker compose --profile app up -d --build`)
2. 이 폴더에서 `docker compose up -d --build`
3. http://localhost:3000 접속 (`npm run dev`와 같은 포트라 둘 중 하나만 실행, 바꾸려면 `.env`에 `FE_PORT=3001`)

프론트 컨테이너는 백엔드 compose가 만든 `examguard_default` 네트워크에 붙어 `app:8080`으로 요청을 넘깁니다. 그래서 백엔드를 먼저 띄워야 합니다.

| 컨테이너 환경 변수 | 설명 |
| --- | --- |
| `API_UPSTREAM` | `/api` 요청을 넘길 백엔드 주소 (기본값 `http://app:8080`). 쿠버네티스에서는 Service의 전체 주소(`http://<서비스>.<네임스페이스>.svc.cluster.local:8080`)를 넣습니다 |

- 백엔드 주소는 요청할 때 찾기 때문에 백엔드가 꺼져 있어도 프론트는 정상 시작하고, 그동안 `/api`는 502를 돌려줍니다.
- 대기 화면 카운트다운 보정을 위해 백엔드 응답의 `Date` 헤더를 그대로 전달합니다 (`proxy_pass_header Date`).
- `/exam/1/take` 같은 경로로 새로고침해도 `index.html`을 돌려줘 화면이 그대로 뜹니다.
- `/healthz`는 쿠버네티스 probe용입니다 (200 `ok`).

### 배포 이미지 (GHCR)

`main`에 push되면 CI가 테스트를 통과한 뒤 이미지를 빌드해 GitHub Container Registry에 올립니다. PR에서는 빌드만 해서 Dockerfile이 깨지지 않았는지 확인합니다.

- 주소: `ghcr.io/team7-examguard/examguard-frontend:<커밋 SHA 전체>`
- 플랫폼: `linux/amd64` (클러스터 노드 기준)
- 쿠버네티스 매니페스트에는 이 SHA 태그를 그대로 씁니다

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
