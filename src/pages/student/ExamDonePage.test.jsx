import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ExamDonePage from "./ExamDonePage";
import { ApiError } from "../../api/client";
import { getExam } from "../../api/studentExam";

vi.mock("../../api/studentExam", () => ({
  getExam: vi.fn(),
}));

const SUBMITTED_AT = new Date(2026, 10, 26, 14, 5).toISOString(); // 2026-11-26 14:05 (이 컴퓨터 시간대)

const EXAM = {
  id: 1,
  title: "중2 수학 1단원 평가",
  status: "OPEN",
  attempt: { status: "SUBMITTED", submittedAt: SUBMITTED_AT },
};

// state: 응시 화면에서 넘겨준 값 (자동 제출이면 { autoSubmitted: true })
const renderDone = (state) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: "/exam/1/done", state }]}>
      <Routes>
        <Route path="/exam/:examId/done" element={<ExamDonePage />} />
        <Route path="/exam/:examId/take" element={<h1>응시 화면</h1>} />
        <Route path="/exam/:examId/wait" element={<h1>대기 화면</h1>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  getExam.mockResolvedValue(EXAM);
});

describe("제출 완료", () => {
  test("시험 제목, 제출 시각, 다른 시험 코드 입력 버튼을 보여준다", async () => {
    renderDone();

    expect(await screen.findByRole("heading", { name: "제출 완료" })).toBeInTheDocument();
    expect(screen.getByText("중2 수학 1단원 평가 답안이 제출됐어요.")).toBeInTheDocument();
    expect(screen.getByText("2026-11-26 14:05")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "다른 시험 코드 입력하기" })).toHaveAttribute("href", "/exam/join");
    expect(screen.queryByText("시험 시간이 끝나 자동으로 제출됐어요.")).not.toBeInTheDocument();
  });

  test("시간이 끝나 자동 제출하고 왔으면 그렇게 알려준다", async () => {
    renderDone({ autoSubmitted: true });
    expect(await screen.findByText("시험 시간이 끝나 자동으로 제출됐어요.")).toBeInTheDocument();
  });

  test("아직 응시 중인 시험이면 응시 화면으로 보낸다", async () => {
    getExam.mockResolvedValue({ ...EXAM, attempt: { status: "IN_PROGRESS", submittedAt: null } });
    renderDone();
    expect(await screen.findByRole("heading", { name: "응시 화면" })).toBeInTheDocument();
  });

  test("입장하지 않은 시험이면 안내를 보여준다", async () => {
    getExam.mockRejectedValue(new ApiError(404, "EXAM_NOT_FOUND", "시험을 찾을 수 없습니다."));
    renderDone();
    expect(await screen.findByText("입장하지 않은 시험입니다.")).toBeInTheDocument();
  });
});
