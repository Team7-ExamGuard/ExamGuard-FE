import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import AdminExamStatusPage from "./AdminExamStatusPage";
import { ApiError } from "../../api/client";
import { closeExam, getExam, getExamStatus } from "../../api/adminExam";

vi.mock("../../api/adminExam", () => ({
  getExam: vi.fn(),
  getExamStatus: vi.fn(),
  closeExam: vi.fn(),
}));

const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

// 표에 보일 시각 (이 컴퓨터 시간대 기준 2026-11-26)
const at = (h, m, s) => new Date(2026, 10, 26, h, m, s).toISOString();

const STUDENTS = [
  {
    loginId: "student1",
    name: "김서준",
    status: "IN_PROGRESS",
    joinedAt: at(13, 55, 10),
    lastSavedAt: at(14, 12, 6),
    answeredCount: 2,
    saveFailCount: 0,
  },
  {
    loginId: "student3",
    name: "박도윤",
    status: "IN_PROGRESS",
    joinedAt: at(13, 57, 40),
    lastSavedAt: at(14, 9, 15),
    answeredCount: 1,
    saveFailCount: 2,
  },
  {
    loginId: "student4",
    name: "최예준",
    status: "SUBMITTED",
    joinedAt: at(13, 54, 21),
    lastSavedAt: at(14, 30, 44),
    answeredCount: 3,
    saveFailCount: 0,
  },
  {
    loginId: "student5",
    name: "정시우",
    status: "WAITING",
    joinedAt: at(14, 1, 3),
    lastSavedAt: null,
    answeredCount: 0,
    saveFailCount: 0,
  },
];

// 진행 중인 시험 현황 (종료까지 정확히 42분 10초)
const statusOf = (overrides = {}) => ({
  id: 1,
  title: "중2 수학 1단원 평가",
  status: "OPEN",
  code: "OPEN01",
  startAt: iso(Date.now() - 10 * MIN),
  endAt: iso(Date.now() + 42 * MIN + 10 * 1000),
  summary: { waiting: 1, inProgress: 2, submitted: 1, saveFailed: 1 },
  students: STUDENTS,
  ...overrides,
});

const renderStatus = () =>
  render(
    <MemoryRouter initialEntries={["/admin/exams/1"]}>
      <Routes>
        <Route path="/admin/exams" element={<h1>시험 목록 화면</h1>} />
        <Route path="/admin/exams/:examId" element={<AdminExamStatusPage />} />
        <Route path="/admin/exams/:examId/edit" element={<h1>편집 화면</h1>} />
      </Routes>
    </MemoryRouter>,
  );

// 처음 현황이 그려질 때까지 기다린다
const loaded = () => screen.findByRole("heading", { level: 1, name: "중2 수학 1단원 평가" });

const rowOf = (name) => screen.getByRole("cell", { name }).closest("tr");
const cellsOf = (name) =>
  within(rowOf(name))
    .getAllByRole("cell")
    .map((td) => td.textContent);
const shownNames = () =>
  screen
    .getAllByRole("row")
    .slice(1) // 머리 행 제외
    .map((tr) => within(tr).getAllByRole("cell")[0].textContent);

beforeEach(() => {
  vi.clearAllMocks();
  getExamStatus.mockResolvedValue(statusOf());
  getExam.mockResolvedValue({ id: 1, questions: [{}, {}, {}] });
});

describe("관리자 시험 현황", () => {
  test("불러오는 동안 안내를 보여준다", () => {
    getExamStatus.mockReturnValue(new Promise(() => {}));
    renderStatus();
    expect(screen.getByText("불러오는 중...")).toBeInTheDocument();
  });

  test("제목, 상태, 종료까지 남은 시간, 시험 코드, 요약 카드를 보여준다", async () => {
    renderStatus();
    await loaded();

    expect(screen.getByText("OPEN")).toBeInTheDocument();
    expect(screen.getByText(/종료까지/)).toHaveTextContent("종료까지 42:10 · 5초마다 자동 갱신");
    expect(screen.getByText("OPEN01")).toBeInTheDocument();

    const cards = [...document.querySelectorAll(".stat-card")].map((card) => card.textContent);
    expect(cards).toEqual(["대기 중1", "응시 중2", "제출 완료1", "저장 실패 발생1"]);
  });

  test("학생마다 이름, 아이디, 상태, 입장·마지막 저장 시각, 답한 문항, 저장 실패 횟수를 보여준다", async () => {
    renderStatus();
    await loaded();

    const headers = screen.getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual(["이름", "아이디", "상태", "입장 시각", "마지막 저장", "답한 문항", "저장 실패"]);
    expect(await screen.findByRole("cell", { name: "2 / 3" })).toBeInTheDocument(); // 문항 수는 따로 받는다
    expect(cellsOf("김서준")).toEqual(["김서준", "student1", "응시 중", "13:55:10", "14:12:06", "2 / 3", "0"]);
    expect(cellsOf("최예준")).toEqual(["최예준", "student4", "제출 완료", "13:54:21", "14:30:44", "3 / 3", "0"]);
    // 아직 저장한 적 없는 학생
    expect(cellsOf("정시우")).toEqual(["정시우", "student5", "대기 중", "14:01:03", "—", "0 / 3", "0"]);
  });

  test("저장 실패가 있는 학생은 실패 횟수를 강조한다", async () => {
    renderStatus();
    await loaded();
    expect(within(rowOf("박도윤")).getByRole("cell", { name: "2" })).toHaveClass("student-fail");
    expect(within(rowOf("김서준")).getByRole("cell", { name: "0" })).not.toHaveClass("student-fail");
  });

  test("문항 수를 못 받으면 답한 문항 수만 보여준다", async () => {
    getExam.mockRejectedValue(new ApiError(500, "INTERNAL_ERROR", "서버 오류가 발생했습니다."));
    renderStatus();
    await loaded();
    expect(cellsOf("김서준")[5]).toBe("2");
  });

  test("필터를 누르면 해당 상태의 학생만 보여준다", async () => {
    renderStatus();
    await loaded();

    const filters = within(screen.getByRole("group", { name: "학생 상태 필터" })).getAllByRole("button");
    expect(filters.map((b) => b.textContent)).toEqual(["전체 4", "대기 중 1", "응시 중 2", "제출 완료 1", "저장 실패 1"]);
    expect(screen.getByRole("button", { name: "전체 4" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "응시 중 2" }));
    expect(shownNames()).toEqual(["김서준", "박도윤"]);
    expect(screen.getByRole("button", { name: "응시 중 2" })).toHaveAttribute("aria-pressed", "true");

    // 저장 실패는 상태와 상관없이 실패 횟수로 거른다
    fireEvent.click(screen.getByRole("button", { name: "저장 실패 1" }));
    expect(shownNames()).toEqual(["박도윤"]);

    fireEvent.click(screen.getByRole("button", { name: "전체 4" }));
    expect(shownNames()).toEqual(["김서준", "박도윤", "최예준", "정시우"]);
  });

  test("필터에 맞는 학생이 없으면 안내를 보여준다", async () => {
    getExamStatus.mockResolvedValue(
      statusOf({ students: STUDENTS.slice(0, 1), summary: { waiting: 0, inProgress: 1, submitted: 0, saveFailed: 0 } }),
    );
    renderStatus();
    await loaded();

    fireEvent.click(screen.getByRole("button", { name: "제출 완료 0" }));
    expect(screen.getByText("해당하는 학생이 없어요.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  test("입장한 학생이 없으면 코드를 알려 주라는 안내를 보여준다", async () => {
    getExamStatus.mockResolvedValue(
      statusOf({ students: [], summary: { waiting: 0, inProgress: 0, submitted: 0, saveFailed: 0 } }),
    );
    renderStatus();
    await loaded();
    expect(screen.getByText(/아직 입장한 학생이 없어요/)).toBeInTheDocument();
  });

  test("시작 전이면 시작까지 남은 시간을 보여준다", async () => {
    getExamStatus.mockResolvedValue(
      statusOf({ status: "PUBLISHED", startAt: iso(Date.now() + 3 * MIN), endAt: iso(Date.now() + 33 * MIN) }),
    );
    renderStatus();
    await loaded();
    expect(screen.getByRole("timer")).toHaveTextContent("03:00");
    expect(screen.getByText(/시작까지/)).toBeInTheDocument();
  });

  test("종료된 시험은 종료 시각을 보여주고 조기 종료 버튼이 없다", async () => {
    getExamStatus.mockResolvedValue(statusOf({ status: "CLOSED", endAt: new Date(2026, 10, 26, 15, 0).toISOString() }));
    renderStatus();
    await loaded();
    expect(screen.getByText(/종료됨/)).toHaveTextContent("종료됨 (11.26 15:00)");
    expect(screen.queryByRole("button", { name: "조기 종료" })).not.toBeInTheDocument();
  });

  test("작성 중(DRAFT) 시험이면 편집 화면으로 보낸다", async () => {
    getExamStatus.mockResolvedValue(statusOf({ status: "DRAFT", code: null }));
    renderStatus();
    expect(await screen.findByRole("heading", { name: "편집 화면" })).toBeInTheDocument();
  });

  test("처음 불러오지 못하면 오류와 목록 링크를 보여준다", async () => {
    getExamStatus.mockRejectedValue(new ApiError(404, "EXAM_NOT_FOUND", "시험을 찾을 수 없습니다."));
    renderStatus();
    expect(await screen.findByRole("alert")).toHaveTextContent("시험을 찾을 수 없습니다.");
    expect(screen.getByRole("link", { name: "시험 목록으로" })).toHaveAttribute("href", "/admin/exams");
  });

  describe("복사", () => {
    afterEach(() => {
      delete navigator.clipboard;
    });

    test("복사 버튼을 누르면 시험 코드를 복사하고 '복사됨'을 보여준다", async () => {
      const writeText = vi.fn().mockResolvedValue();
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      renderStatus();
      await loaded();

      fireEvent.click(screen.getByRole("button", { name: "복사" }));
      expect(writeText).toHaveBeenCalledWith("OPEN01");
      expect(await screen.findByRole("button", { name: "복사됨" })).toBeInTheDocument();
    });
  });

  describe("5초마다 갱신", () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

    test("5초마다 현황을 다시 받아 표를 바꾼다", async () => {
      renderStatus();
      await loaded();
      expect(getExamStatus).toHaveBeenCalledTimes(1);

      getExamStatus.mockResolvedValue(
        statusOf({
          students: STUDENTS.map((s) => (s.loginId === "student1" ? { ...s, status: "SUBMITTED", answeredCount: 3 } : s)),
          summary: { waiting: 1, inProgress: 1, submitted: 2, saveFailed: 1 },
        }),
      );
      await wait(5000);

      expect(getExamStatus).toHaveBeenCalledTimes(2);
      expect(cellsOf("김서준")[2]).toBe("제출 완료");
      expect(screen.getByRole("button", { name: "제출 완료 2" })).toBeInTheDocument();
    });

    test("갱신에 실패하면 이전 현황을 그대로 두고 안내를 보여준다", async () => {
      renderStatus();
      await loaded();

      getExamStatus.mockRejectedValue(new ApiError(0, "NETWORK_ERROR", "네트워크에 연결할 수 없습니다."));
      await wait(5000);
      expect(screen.getByRole("status")).toHaveTextContent("최신 현황을 불러오지 못했어요.");
      expect(rowOf("김서준")).toBeInTheDocument();

      // 다시 성공하면 안내가 사라진다
      getExamStatus.mockResolvedValue(statusOf());
      await wait(5000);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    test("화면을 떠나면 더 이상 요청하지 않는다", async () => {
      const { unmount } = renderStatus();
      await loaded();
      unmount();
      await wait(15000);
      expect(getExamStatus).toHaveBeenCalledTimes(1);
    });
  });

  describe("조기 종료", () => {
    test("확인 창에서 종료하면 시험을 닫고 종료된 현황을 보여준다", async () => {
      closeExam.mockResolvedValue({ endAt: new Date().toISOString() });
      renderStatus();
      await loaded();

      fireEvent.click(screen.getByRole("button", { name: "조기 종료" }));
      const dialog = screen.getByRole("dialog", { name: "시험을 지금 종료할까요?" });
      expect(dialog).toHaveTextContent("응시 중인 학생 2명의 답안은 마지막으로 저장된 상태로 제출돼요.");

      getExamStatus.mockResolvedValue(statusOf({ status: "CLOSED", endAt: new Date().toISOString() }));
      fireEvent.click(within(dialog).getByRole("button", { name: "종료하기" }));

      expect(await screen.findByText("CLOSED")).toBeInTheDocument();
      expect(closeExam).toHaveBeenCalledWith("1");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "조기 종료" })).not.toBeInTheDocument();
    });

    test("시작 전 시험을 종료하면 학생이 볼 수 없다고 알려 준다", async () => {
      getExamStatus.mockResolvedValue(
        statusOf({
          status: "PUBLISHED",
          startAt: iso(Date.now() + 3 * MIN),
          students: [],
          summary: { waiting: 0, inProgress: 0, submitted: 0, saveFailed: 0 },
        }),
      );
      renderStatus();
      await loaded();

      fireEvent.click(screen.getByRole("button", { name: "조기 종료" }));
      expect(screen.getByRole("dialog")).toHaveTextContent("아직 시작 전이라 종료하면 학생이 이 시험을 볼 수 없어요.");
    });

    test("취소하면 확인 창만 닫힌다", async () => {
      renderStatus();
      await loaded();

      fireEvent.click(screen.getByRole("button", { name: "조기 종료" }));
      fireEvent.click(screen.getByRole("button", { name: "취소" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(closeExam).not.toHaveBeenCalled();
    });

    test("종료에 실패하면 확인 창에 오류를 보여준다", async () => {
      closeExam.mockRejectedValue(new ApiError(409, "EXAM_NOT_OPEN", "종료할 수 없는 상태입니다."));
      renderStatus();
      await loaded();

      fireEvent.click(screen.getByRole("button", { name: "조기 종료" }));
      fireEvent.click(screen.getByRole("button", { name: "종료하기" }));

      const dialog = screen.getByRole("dialog");
      expect(await within(dialog).findByRole("alert")).toHaveTextContent("종료할 수 없는 상태입니다.");
      expect(within(dialog).getByRole("button", { name: "종료하기" })).toBeEnabled();
    });
  });
});
