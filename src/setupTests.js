// toBeInTheDocument() 같은 DOM 매처를 Vitest의 expect에 추가
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest는 전역 afterEach를 쓰지 않으므로 테스트마다 렌더링한 화면을 직접 정리
afterEach(() => cleanup());
