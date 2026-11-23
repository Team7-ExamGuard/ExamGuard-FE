import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import App from "../../App";
import { getDb, resetMockDb } from "../../api/mock/db";

const STUDENT1 = { loginId: "student1", name: "김학생", role: "STUDENT", accessToken: "mock-token-student1" };

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("VITE_USE_MOCK", "true");
  resetMockDb();
  localStorage.setItem("user", JSON.stringify(STUDENT1));
  window.history.pushState({}, "", "/exam/join");
});

const join = (code) => {
  render(<App />);
  fireEvent.change(screen.getByLabelText("시험 코드"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "입장하기" }));
};

// mock에 student1의 응시 기록을 넣는다
const addAttempt = (examId, status) =>
  getDb().attempts.push({ examId, loginId: "student1", status, version: 0, answers: {}, submittedAt: null });

describe("시험 코드 입력", () => {
  test("코드를 비워 두면 입력 안내를 보여준다", () => {
    join("   ");
    expect(screen.getByRole("alert")).toHaveTextContent("시험 코드를 입력하세요.");
  });

  test("입력한 코드는 대문자로 바뀐다", () => {
    render(<App />);
    const input = screen.getByLabelText("시험 코드");
    fireEvent.change(input, { target: { value: "wait01" } });
    expect(input).toHaveValue("WAIT01");
  });

  test("처음 입장하면 대기 화면으로 이동한다", async () => {
    join("WAIT01");
    await vi.waitFor(() => expect(window.location.pathname).toBe("/exam/2/wait"));
  });

  test("응시 중이던 시험이면 바로 응시 화면으로 이동한다", async () => {
    addAttempt(1, "IN_PROGRESS");
    join("OPEN01");
    await vi.waitFor(() => expect(window.location.pathname).toBe("/exam/1/take"));
  });

  test("존재하지 않는 코드면 안내를 보여준다", async () => {
    join("NOPE99");
    expect(await screen.findByRole("alert")).toHaveTextContent("존재하지 않는 시험 코드입니다");
    expect(window.location.pathname).toBe("/exam/join");
  });

  test("공개 전 시험이면 안내를 보여준다", async () => {
    getDb().exams.find((e) => e.id === 3).code = "DRAFT1"; // DRAFT 시험에 코드가 있다고 가정
    join("DRAFT1");
    expect(await screen.findByRole("alert")).toHaveTextContent("아직 공개되지 않은 시험입니다");
  });

  test("이미 종료된 시험이면 안내를 보여준다", async () => {
    join("DONE01");
    expect(await screen.findByRole("alert")).toHaveTextContent("이미 종료된 시험입니다");
  });

  test("이미 제출한 시험이면 안내를 보여준다", async () => {
    addAttempt(1, "SUBMITTED");
    join("OPEN01");
    expect(await screen.findByRole("alert")).toHaveTextContent("이미 제출한 시험입니다");
  });
});
