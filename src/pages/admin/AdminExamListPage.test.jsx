import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import AdminExamListPage from "./AdminExamListPage";
import { ApiError } from "../../api/client";
import { getExams } from "../../api/adminExam";

vi.mock("../../api/adminExam", () => ({
  getExams: vi.fn(),
}));

// 2026-11-26 14:00 ~ 15:00 (이 컴퓨터 시간대)
const START_AT = new Date(2026, 10, 26, 14, 0).toISOString();
const END_AT = new Date(2026, 10, 26, 15, 0).toISOString();

const OPEN_EXAM = {
  id: 1,
  title: "중2 수학 1단원 평가",
  status: "OPEN",
  code: "OPEN01",
  startAt: START_AT,
  endAt: END_AT,
  joinedCount: 12,
};

// 작성 중인 시험은 코드·시각이 아직 없을 수 있다
const DRAFT_EXAM = {
  id: 3,
  title: "",
  status: "DRAFT",
  code: null,
  startAt: null,
  endAt: null,
  joinedCount: 0,
};

// 이동한 화면에서 뒤로 가기 (기록이 몇 번 쌓였는지 확인용)
function StatusStub() {
  const navigate = useNavigate();
  return (
    <>
      <h1>현황 화면</h1>
      <button type="button" onClick={() => navigate(-1)}>
        뒤로
      </button>
    </>
  );
}

const renderList = () =>
  render(
    <MemoryRouter initialEntries={["/admin/exams"]}>
      <Routes>
        <Route path="/admin/exams" element={<AdminExamListPage />} />
        <Route path="/admin/exams/new" element={<h1>새 시험 화면</h1>} />
        <Route path="/admin/exams/:examId/edit" element={<h1>편집 화면</h1>} />
        <Route path="/admin/exams/:examId" element={<StatusStub />} />
      </Routes>
    </MemoryRouter>,
  );

// 제목 칸 글자로 표의 행을 찾는다
const rowOf = (title) => screen.getByRole("link", { name: title }).closest("tr");

beforeEach(() => {
  vi.clearAllMocks();
  getExams.mockResolvedValue([OPEN_EXAM, DRAFT_EXAM]);
});

describe("관리자 시험 목록", () => {
  test("불러오는 동안 안내를 보여준다", () => {
    getExams.mockReturnValue(new Promise(() => {})); // 응답이 오지 않는 상태
    renderList();
    expect(screen.getByText("불러오는 중...")).toBeInTheDocument();
  });

  test("시험마다 제목, 상태, 코드, 시작·종료 시각, 입장 인원을 보여준다", async () => {
    renderList();

    await screen.findByRole("table");
    const headers = screen.getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual(["제목", "상태", "시험 코드", "시작", "종료", "입장 인원"]);

    const cells = within(rowOf("중2 수학 1단원 평가"))
      .getAllByRole("cell")
      .map((td) => td.textContent);
    expect(cells).toEqual(["중2 수학 1단원 평가", "OPEN", "OPEN01", "11.26 14:00", "11.26 15:00", "12명"]);
  });

  test("작성 중인 시험은 비어 있는 값을 '—'와 '(제목 없음)'으로 보여준다", async () => {
    renderList();

    await screen.findByRole("table");
    const cells = within(rowOf("(제목 없음)"))
      .getAllByRole("cell")
      .map((td) => td.textContent);
    expect(cells).toEqual(["(제목 없음)", "DRAFT", "—", "—", "—", "0명"]);
  });

  test("제목 아래와 표 아래에 안내 문구를 보여준다", async () => {
    renderList();
    expect(screen.getByText("시험을 공개하면 학생에게 줄 시험 코드가 발급돼요.")).toBeInTheDocument();
    expect(
      await screen.findByText("행을 누르면 DRAFT는 편집 화면, 그 외 상태는 현황 화면으로 이동해요."),
    ).toBeInTheDocument();
  });

  test("새 시험 만들기 버튼은 새 시험 화면으로 간다", () => {
    renderList();
    expect(screen.getByRole("link", { name: "새 시험 만들기" })).toHaveAttribute("href", "/admin/exams/new");
  });

  test("작성 중(DRAFT) 시험 행을 누르면 편집 화면으로 간다", async () => {
    renderList();
    await screen.findByRole("table");

    expect(screen.getByRole("link", { name: "(제목 없음)" })).toHaveAttribute("href", "/admin/exams/3/edit");
    fireEvent.click(within(rowOf("(제목 없음)")).getByText("DRAFT"));
    expect(screen.getByRole("heading", { name: "편집 화면" })).toBeInTheDocument();
  });

  test("공개된 시험 행을 누르면 현황 화면으로 간다", async () => {
    renderList();
    await screen.findByRole("table");

    expect(screen.getByRole("link", { name: "중2 수학 1단원 평가" })).toHaveAttribute("href", "/admin/exams/1");
    fireEvent.click(within(rowOf("중2 수학 1단원 평가")).getByText("12명"));
    expect(screen.getByRole("heading", { name: "현황 화면" })).toBeInTheDocument();
  });

  test("제목 링크를 누르면 해당 화면으로 한 번만 이동한다", async () => {
    renderList();
    await screen.findByRole("table");

    fireEvent.click(screen.getByRole("link", { name: "중2 수학 1단원 평가" }));
    expect(screen.getByRole("heading", { name: "현황 화면" })).toBeInTheDocument();

    // 행 클릭까지 같이 일어났다면 기록이 두 번 쌓여 뒤로 가도 현황 화면에 남는다
    fireEvent.click(screen.getByRole("button", { name: "뒤로" }));
    expect(screen.getByRole("heading", { name: "시험 목록" })).toBeInTheDocument();
  });

  test("시험이 없으면 만들기 안내를 보여준다", async () => {
    getExams.mockResolvedValue([]);
    renderList();

    expect(await screen.findByText(/아직 만든 시험이 없어요/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  test("불러오지 못하면 오류 문구를 보여준다", async () => {
    getExams.mockRejectedValue(new ApiError(500, "INTERNAL_ERROR", "서버 오류가 발생했습니다."));
    renderList();

    expect(await screen.findByRole("alert")).toHaveTextContent("서버 오류가 발생했습니다.");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
