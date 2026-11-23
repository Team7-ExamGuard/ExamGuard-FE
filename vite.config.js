import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  // .env 전체를 읽는다 (VITE_가 없는 API_PROXY_TARGET은 화면 코드에 노출되지 않음)
  const env = loadEnv(mode, process.cwd(), "");

  // 개발 서버(npm run dev)와 미리보기(npm run preview)에서 /api 요청을 백엔드로 넘긴다.
  // 브라우저는 같은 주소(localhost:3000)로만 요청하므로 CORS가 필요 없고,
  // 백엔드 응답의 Date 헤더도 읽을 수 있다 (카운트다운 서버 시각 보정에 사용).
  // 배포 환경에서는 Nginx·Gateway가 같은 역할을 한다.
  const proxy = {
    "/api": {
      target: env.API_PROXY_TARGET || "http://localhost:8080",
      changeOrigin: true,
    },
  };

  return {
    plugins: [react()],
    server: {
      port: 3000, // CRA 때와 같은 주소 (http://localhost:3000)
      proxy,
    },
    preview: {
      port: 3000,
      proxy,
    },
    test: {
      environment: "jsdom",
      setupFiles: "./src/setupTests.js",
    },
  };
});
