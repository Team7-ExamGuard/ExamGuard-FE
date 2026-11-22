import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000, // CRA 때와 같은 주소 (http://localhost:3000)
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/setupTests.js",
  },
});
