import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores(["dist", "build"]),
  {
    files: ["**/*.{js,jsx}"],
    extends: [js.configs.recommended, reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: {
      ecmaVersion: "latest",
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // 대문자로 시작하는 상수, _로 시작하는 인자, 나머지 객체에서 빼려고 꺼낸 값({ answer, ...q })은 미사용 경고에서 제외
      "no-unused-vars": ["error", { varsIgnorePattern: "^[A-Z_]", argsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  {
    // vite.config.js 등 Node에서 실행되는 설정 파일
    files: ["*.config.js"],
    languageOptions: { globals: globals.node },
  },
]);
