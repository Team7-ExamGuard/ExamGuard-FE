import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ExamTakePage from "./ExamTakePage";
import { ApiError } from "../../api/client";
import { getExam, getQuestions } from "../../api/studentExam";

// 서버 대신 응답을 직접 정한다
vi.mock("../../api/studentExam", () => ({ getExam: vi.fn(), getQuestions: vi.fn() }));

const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

const EXAM = {
  id: 1,
  title: "자료구조 중간고사",
  status: "OPEN",
  startAt: iso(Date.now() - 10 * MIN),
  endAt: iso(Date.now() + 50 * MIN),
  questionCount: 3,
  attempt: { status: "IN_PROGRESS", submittedAt: null },
};

const QUESTIONS = [
  { id: 11, order: 1, type: "MULTIPLE_CHOICE", content: "스택의 특징으로 옳은 것은?", options: ["FIFO", "LIFO", "랜덤 접근", "우선순위 기반"] },
  { id: 12, order: 2, type: "SHORT_ANSWER", content: "HTTP 기본 포트 번호는?", options: null },
  { id: 13, order: 3, type: "MULTIPLE_CHOICE", content: "시간 복잡도 O(log n)인 탐색은?", options: ["선형 탐색", "이진 탐색", "깊이 우선 탐색", "버블 정렬"] },
];

const renderTake = () =>
  render(
    <MemoryRouter initialEntries={["/exam/1/take"]}>
      <Routes>
        <Route path="/exam/:examId/take" element={<ExamTakePage />} />
        <Route path="/exam/:examId/wait" element={<h1>대기 화면</h1>} />
        <Route path="/exam/:examId/done" element={<h1>제출 완료 화면</h1>} />
        <Route path="/exam/join" element={<h1>시험 코드 입력</h1>} />
      </Routes>
    </MemoryRouter>,
  );

// 문항 본문 제목이 나타날 때까지 기다린다
const waitForQuestion = (content) => screen.findByRole("heading", { level: 2, name: content });

beforeEach(() => {
  vi.clearAllMocks();
  getExam.mockResolvedValue(EXAM);
  getQuestions.mockResolvedValue(QUESTIONS);
});

describe("시험 응시", () => {
  test("제목, 남은 시간, 첫 문항과 문항 번호를 보여준다", async () => {
    renderTake();

    expect(await waitForQuestion("스택의 특징으로 옳은 것은?")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "자료구조 중간고사" })).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/^(49|50):\d\d$/);
    expect(screen.getByText("1번 · 객관식")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "1번 (미답)" })).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("button", { name: "3번 (미답)" })).toBeInTheDocument();
    expect(getQuestions).toHaveBeenCalledWith("1");
  });

  test("객관식 보기를 고르면 답함으로 바뀐다", async () => {
    renderTake();
    await waitForQuestion("스택의 특징으로 옳은 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /LIFO/ }));

    expect(screen.getByRole("radio", { name: /LIFO/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "1번 (답함)" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "문항 목록" })).toHaveTextContent("1 / 3 답함");
  });

  test("단답형은 입력하면 답함, 지우면 다시 미답이 된다", async () => {
    renderTake();
    await waitForQuestion("스택의 특징으로 옳은 것은?");
    fireEvent.click(screen.getByRole("button", { name: "2번 (미답)" }));

    const input = screen.getByLabelText("답 입력");
    fireEvent.change(input, { target: { value: "80" } });
    expect(input).toHaveValue("80");
    expect(screen.getByRole("button", { name: "2번 (답함)" })).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByRole("button", { name: "2번 (미답)" })).toBeInTheDocument();
  });

  test("이전/다음으로 이동하고, 처음과 끝에서는 버튼이 비활성화된다", async () => {
    renderTake();
    await waitForQuestion("스택의 특징으로 옳은 것은?");
    expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.getByText("2번 · 단답형")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(await waitForQuestion("시간 복잡도 O(log n)인 탐색은?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "이전" }));
    expect(screen.getByText("2번 · 단답형")).toBeInTheDocument();
  });

  test("다른 문항에 갔다 와도 고른 답이 유지된다", async () => {
    renderTake();
    await waitForQuestion("스택의 특징으로 옳은 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /LIFO/ }));
    fireEvent.click(screen.getByRole("button", { name: "3번 (미답)" }));
    fireEvent.click(screen.getByRole("button", { name: "1번 (답함)" }));

    expect(screen.getByRole("radio", { name: /LIFO/ })).toBeChecked();
  });

  test("아직 시작 전이면 대기 화면으로 이동한다", async () => {
    getQuestions.mockRejectedValue(new ApiError(403, "EXAM_NOT_STARTED", "아직 시작 전입니다."));
    renderTake();
    expect(await screen.findByRole("heading", { name: "대기 화면" })).toBeInTheDocument();
  });

  test("이미 제출한 시험이면 제출 완료 화면으로 이동한다", async () => {
    getQuestions.mockRejectedValue(new ApiError(409, "ALREADY_SUBMITTED", "이미 제출한 시험입니다."));
    renderTake();
    expect(await screen.findByRole("heading", { name: "제출 완료 화면" })).toBeInTheDocument();
  });

  test("종료된 시험이면 안내와 코드 입력으로 돌아가는 버튼을 보여준다", async () => {
    getQuestions.mockRejectedValue(new ApiError(409, "EXAM_CLOSED", "이미 종료된 시험입니다."));
    renderTake();
    expect(await screen.findByRole("alert")).toHaveTextContent("이미 종료된 시험입니다.");
    expect(screen.getByRole("link", { name: "다른 시험 코드 입력하기" })).toHaveAttribute("href", "/exam/join");
  });
});
