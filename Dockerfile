# syntax=docker/dockerfile:1

# ---------- 1단계: 빌드 ----------
FROM node:24-alpine AS build
WORKDIR /app

# package*.json만 먼저 복사 → 코드만 바뀌면 npm ci 레이어를 재사용
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY . .

# VITE_ 변수는 빌드할 때 결과물에 들어간다. 이미지는 항상 실제 백엔드를 쓰도록 mock을 끈다.
# (.env는 .dockerignore로 제외하고, 여기서 정한 값이 .env보다 우선한다)
ARG VITE_USE_MOCK=false
ENV VITE_USE_MOCK=${VITE_USE_MOCK}
RUN npm run build

# ---------- 2단계: 실행 ----------
# root가 아닌 사용자로 실행되는 Nginx 이미지 (8080 포트에서 대기)
FROM nginxinc/nginx-unprivileged:1.29-alpine

# /api 요청을 넘길 백엔드 주소. 기본값은 ExamGuard-BE docker compose의 app 서비스.
# 쿠버네티스에서는 Service 주소로 바꾼다 (예: http://examguard-backend.examguard.svc.cluster.local:8080)
ENV API_UPSTREAM=http://app:8080
# 컨테이너의 /etc/resolv.conf에서 DNS 서버를 읽어 NGINX_LOCAL_RESOLVERS로 넘긴다 (nginx.conf.template의 resolver)
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1

# 시작할 때 /etc/nginx/templates/*.template의 ${변수}를 채워 /etc/nginx/conf.d/에 만든다
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
