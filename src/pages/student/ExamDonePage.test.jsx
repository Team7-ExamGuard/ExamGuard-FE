import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ExamDonePage from "./ExamDonePage";
import { ApiError } from "../../api/client";
import { getExam } from "../../api/studentExam";

vi.mock("../../api/studentExam", () => ({
  getExam: vi.fn(),
}));

const SUBMITTED_AT = new Date(2026, 10, 26, 14, 5, 9).toISOString(); // 2026-11-26 14:05:09 (이 컴퓨터 시간대)

const EXAM = {
  id: 1,
  title: "중2 수학 1단원 평가",
  status: "OPEN",
  questionCount: 3,
  attempt: { status: "SUBMITTED", submittedAt: SUBMITTED_AT },
};

// state: 응시 화면에서 넘겨준 값 { answeredCount, autoSubmitted }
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
  // 제출 정보 상자의 [항목, 값] 목록
  const infoRows = () =>
    [...document.querySelectorAll(".done-info div")].map((row) => [
      row.querySelector("dt").textContent,
      row.querySelector("dd").textContent,
    ]);

  test("시험 제목, 제출 시각, 답한 문항 수, 다른 시험 코드 입력 버튼을 보여준다", async () => {
    renderDone({ answeredCount: 2 });

    expect(await screen.findByRole("heading", { name: "제출이 완료됐어요" })).toBeInTheDocument();
    expect(screen.getByText("중2 수학 1단원 평가")).toBeInTheDocument();
    expect(infoRows()).toEqual([
      ["제출 시각", "2026.11.26 14:05:09"],
      ["답한 문항", "2 / 3"],
    ]);
    expect(screen.getByText("제출한 답안은 수정할 수 없어요.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "다른 시험 코드 입력" })).toHaveAttribute("href", "/exam/join");
    expect(screen.queryByText("시험 시간이 끝나 자동으로 제출됐어요.")).not.toBeInTheDocument();
  });

  test("답한 문항 수를 넘겨받지 못했으면(다른 경로로 들어온 경우 등) 그 줄은 빼고 보여준다", async () => {
    renderDone();
    await screen.findByRole("heading", { name: "제출이 완료됐어요" });
    expect(infoRows()).toEqual([["제출 시각", "2026.11.26 14:05:09"]]);
  });

  test("하나도 답하지 않고 제출했으면 0개로 보여준다", async () => {
    renderDone({ answeredCount: 0 });
    await screen.findByRole("heading", { name: "제출이 완료됐어요" });
    expect(infoRows()[1]).toEqual(["답한 문항", "0 / 3"]);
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
