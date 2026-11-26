import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ExamWaitPage from "./ExamWaitPage";
import { ApiError } from "../../api/client";
import { getExam, getQuestions } from "../../api/studentExam";

// 서버 대신 응답을 직접 정한다
vi.mock("../../api/studentExam", () => ({ getExam: vi.fn(), getQuestions: vi.fn() }));

const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

// 시작 시각을 지금 기준으로 정한 시험 정보
const examStartingIn = (ms, overrides = {}) => ({
  id: 2,
  title: "중3 영어 월말 테스트",
  status: "PUBLISHED",
  startAt: iso(Date.now() + ms),
  endAt: iso(Date.now() + ms + 30 * MIN),
  questionCount: 3,
  attempt: { status: "WAITING", submittedAt: null },
  ...overrides,
});

const renderWait = () =>
  render(
    <MemoryRouter initialEntries={["/exam/2/wait"]}>
      <Routes>
        <Route path="/exam/:examId/wait" element={<ExamWaitPage />} />
        <Route path="/exam/:examId/take" element={<h1>응시 화면</h1>} />
        <Route path="/exam/:examId/done" element={<h1>제출 완료 화면</h1>} />
        <Route path="/exam/join" element={<h1>시험 코드 입력</h1>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  getQuestions.mockResolvedValue([]);
});

describe("시험 대기", () => {
  test("시험 정보와 시작까지 남은 시간을 보여준다", async () => {
    getExam.mockResolvedValue(examStartingIn(3 * MIN));
    renderWait();

    expect(await screen.findByRole("heading", { name: "중3 영어 월말 테스트" })).toBeInTheDocument();
    expect(screen.getByText("PUBLISHED")).toBeInTheDocument();
    expect(screen.getByText("3문항 · 제한 시간 30분")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/^0[23]:\d\d$/);
    expect(getQuestions).not.toHaveBeenCalled();
  });

  test("시작 시각이 되면 문항을 받고 응시 화면으로 이동한다", async () => {
    getExam.mockResolvedValue(examStartingIn(1000));
    renderWait();

    expect(await screen.findByRole("heading", { name: "응시 화면" }, { timeout: 3000 })).toBeInTheDocument();
    expect(getQuestions).toHaveBeenCalledWith("2");
  });

  test("서버가 아직 시작 전(403)이면 잠시 뒤 다시 요청한다", async () => {
    getExam.mockResolvedValue(examStartingIn(0));
    getQuestions
      .mockRejectedValueOnce(new ApiError(403, "EXAM_NOT_STARTED", "아직 시작 전입니다."))
      .mockResolvedValueOnce([]);
    renderWait();

    expect(await screen.findByRole("heading", { name: "응시 화면" }, { timeout: 4000 })).toBeInTheDocument();
    expect(getQuestions).toHaveBeenCalledTimes(2);
  });

  test("이미 시작된 시험이면 바로 응시 화면으로 이동한다", async () => {
    getExam.mockResolvedValue(examStartingIn(-5 * MIN, { status: "OPEN" }));
    renderWait();
    expect(await screen.findByRole("heading", { name: "응시 화면" })).toBeInTheDocument();
  });

  test("응시 중이던 시험이면 문항 요청 없이 응시 화면으로 이동한다", async () => {
    getExam.mockResolvedValue(examStartingIn(-5 * MIN, { status: "OPEN", attempt: { status: "IN_PROGRESS" } }));
    renderWait();
    expect(await screen.findByRole("heading", { name: "응시 화면" })).toBeInTheDocument();
    expect(getQuestions).not.toHaveBeenCalled();
  });

  test("이미 제출한 시험이면 제출 완료 화면으로 이동한다", async () => {
    getExam.mockResolvedValue(examStartingIn(-5 * MIN, { attempt: { status: "SUBMITTED" } }));
    renderWait();
    expect(await screen.findByRole("heading", { name: "제출 완료 화면" })).toBeInTheDocument();
  });

  test("종료된 시험이면 안내와 코드 입력으로 돌아가는 버튼을 보여준다", async () => {
    getExam.mockResolvedValue(examStartingIn(-60 * MIN, { status: "CLOSED" }));
    renderWait();
    expect(await screen.findByRole("alert")).toHaveTextContent("이미 종료된 시험입니다.");
    expect(screen.getByRole("link", { name: "다른 시험 코드 입력하기" })).toHaveAttribute("href", "/exam/join");
  });

  test("입장하지 않은 시험이면 안내를 보여준다", async () => {
    getExam.mockRejectedValue(new ApiError(404, "EXAM_NOT_FOUND", "시험을 찾을 수 없습니다."));
    renderWait();
    expect(await screen.findByRole("alert")).toHaveTextContent("입장하지 않은 시험입니다.");
  });
});
