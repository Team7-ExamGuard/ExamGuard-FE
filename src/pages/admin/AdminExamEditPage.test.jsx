import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import AdminExamEditPage from "./AdminExamEditPage";
import { ApiError } from "../../api/client";
import { createExam, getExam, publishExam, updateExam } from "../../api/adminExam";

vi.mock("../../api/adminExam", () => ({
  getExam: vi.fn(),
  createExam: vi.fn(),
  updateExam: vi.fn(),
  publishExam: vi.fn(),
}));

// 테스트를 언제 돌려도 미래인 시각 (이 컴퓨터 시간대)
const START = new Date(2099, 11, 10, 10, 0).toISOString();
const END = new Date(2099, 11, 10, 11, 0).toISOString();

const DRAFT_EXAM = {
  id: 3,
  title: "중1 과학 단원평가",
  status: "DRAFT",
  code: null,
  startAt: START,
  endAt: END,
  questions: [
    {
      id: 31,
      order: 1,
      type: "MULTIPLE_CHOICE",
      content: "물질의 세 가지 상태가 아닌 것은?",
      options: ["고체", "액체", "기체", "전기"],
      answer: 3,
    },
    { id: 32, order: 2, type: "SHORT_ANSWER", content: "1기압에서 물이 끓는 온도는 몇 ℃인가?", options: null, answer: "100" },
  ],
};

// 저장 요청 본문에 들어갈 기존 문항 (order 없이)
const SAVED_QUESTIONS = DRAFT_EXAM.questions.map(({ id, type, content, options, answer }) => ({
  id,
  type,
  content,
  options,
  answer,
}));

// 지금 주소 (새 시험을 저장하면 편집 주소로 바뀌는지 확인용)
function CurrentPath() {
  return <p data-testid="path">{useLocation().pathname}</p>;
}

// 편집 화면에서 바로 새 시험 주소로 이동
function GoNew() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate("/admin/exams/new")}>
      새 시험으로 이동
    </button>
  );
}

const renderEdit = (path = "/admin/exams/3/edit") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <CurrentPath />
      <GoNew />
      <Routes>
        <Route path="/admin/exams" element={<h1>시험 목록 화면</h1>} />
        <Route path="/admin/exams/new" element={<AdminExamEditPage />} />
        <Route path="/admin/exams/:examId/edit" element={<AdminExamEditPage />} />
        <Route path="/admin/exams/:examId" element={<h1>현황 화면</h1>} />
      </Routes>
    </MemoryRouter>,
  );

const loaded = () => screen.findByRole("heading", { level: 1, name: "시험 편집" });
const currentPath = () => screen.getByTestId("path").textContent;
const questionTexts = () =>
  screen.queryAllByRole("listitem").map((li) => [...li.querySelectorAll("span")].map((s) => s.textContent));
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label, value, container = screen) =>
  fireEvent.change(container.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  getExam.mockResolvedValue(DRAFT_EXAM);
  createExam.mockResolvedValue({ id: 1001 });
  updateExam.mockResolvedValue({ id: 3 });
  publishExam.mockResolvedValue({ code: "A1B2C3" });
});

describe("관리자 시험 편집: 불러오기", () => {
  test("불러오는 동안 안내를 보여준다", () => {
    getExam.mockReturnValue(new Promise(() => {}));
    renderEdit();
    expect(screen.getByText("불러오는 중...")).toBeInTheDocument();
  });

  test("작성 중인 시험의 기본 정보와 문항 목록을 보여준다", async () => {
    renderEdit();
    await loaded();

    expect(getExam).toHaveBeenCalledWith("3");
    expect(screen.getByText("DRAFT")).toBeInTheDocument();
    expect(screen.getByLabelText("제목")).toHaveValue("중1 과학 단원평가");
    expect(screen.getByLabelText("시작 시각")).toHaveValue("2099-12-10T10:00");
    expect(screen.getByLabelText("종료 시각")).toHaveValue("2099-12-10T11:00");
    expect(screen.getByRole("heading", { name: "문항 2개" })).toBeInTheDocument();
    expect(questionTexts()).toEqual([
      ["1", "객관식", "물질의 세 가지 상태가 아닌 것은?"],
      ["2", "단답형", "1기압에서 물이 끓는 온도는 몇 ℃인가?"],
    ]);
    expect(screen.getByText("공개하면 시험 코드가 발급되고, 이후에는 시험을 수정할 수 없어요.")).toBeInTheDocument();
  });

  test("새 시험은 빈 입력칸과 문항 추가 안내로 시작한다", () => {
    renderEdit("/admin/exams/new");

    expect(screen.getByRole("heading", { level: 1, name: "새 시험 만들기" })).toBeInTheDocument();
    expect(getExam).not.toHaveBeenCalled();
    expect(screen.getByLabelText("제목")).toHaveValue("");
    expect(screen.getByLabelText("시작 시각")).toHaveValue("");
    expect(screen.getByRole("heading", { name: "문항 0개" })).toBeInTheDocument();
    expect(screen.getByText(/아직 문항이 없어요/)).toBeInTheDocument();
  });

  test("이미 공개된 시험이면 현황 화면으로 보낸다", async () => {
    getExam.mockResolvedValue({ ...DRAFT_EXAM, status: "OPEN", code: "OPEN01" });
    renderEdit();
    expect(await screen.findByRole("heading", { name: "현황 화면" })).toBeInTheDocument();
    expect(currentPath()).toBe("/admin/exams/3");
  });

  test("불러오지 못하면 오류와 목록 링크를 보여준다", async () => {
    getExam.mockRejectedValue(new ApiError(404, "EXAM_NOT_FOUND", "시험을 찾을 수 없습니다."));
    renderEdit();
    expect(await screen.findByRole("alert")).toHaveTextContent("시험을 찾을 수 없습니다.");
    expect(screen.getByRole("link", { name: "시험 목록으로" })).toHaveAttribute("href", "/admin/exams");
  });

  test("편집 중에 새 시험 주소로 가면 이전 시험 값이 남지 않는다", async () => {
    renderEdit();
    await loaded();

    click("새 시험으로 이동");
    expect(screen.getByRole("heading", { level: 1, name: "새 시험 만들기" })).toBeInTheDocument();
    expect(screen.getByLabelText("제목")).toHaveValue("");
    expect(questionTexts()).toEqual([]);
  });
});

describe("관리자 시험 편집: 문항", () => {
  test("객관식 문항을 추가한다 (내용이 비어 있으면 막는다)", async () => {
    renderEdit();
    await loaded();

    click("문항 추가");
    const dialog = screen.getByRole("dialog", { name: "문항 추가" });
    expect(within(dialog).getByRole("radio", { name: "객관식" })).toBeChecked();

    fireEvent.click(within(dialog).getByRole("button", { name: "확인" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("문항 내용을 입력하세요.");

    type("문항 내용", "식물이 광합성으로 내보내는 기체는?", within(dialog));
    ["산소", "질소", "수소", "이산화탄소"].forEach((v, i) => type(`${i + 1}번 보기`, v, within(dialog)));
    fireEvent.click(within(dialog).getByRole("radio", { name: "1번 보기를 정답으로" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "확인" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "문항 3개" })).toBeInTheDocument();
    expect(questionTexts()[2]).toEqual(["3", "객관식", "식물이 광합성으로 내보내는 기체는?"]);

    click("임시 저장");
    expect(await screen.findByRole("status")).toHaveTextContent("임시 저장했어요");
    expect(updateExam).toHaveBeenCalledWith("3", {
      title: "중1 과학 단원평가",
      startAt: START,
      endAt: END,
      questions: [
        ...SAVED_QUESTIONS,
        {
          id: undefined, // 새 문항은 id 없이 보낸다
          type: "MULTIPLE_CHOICE",
          content: "식물이 광합성으로 내보내는 기체는?",
          options: ["산소", "질소", "수소", "이산화탄소"],
          answer: 0,
        },
      ],
    });
  });

  test("단답형 문항을 고친다", async () => {
    renderEdit();
    await loaded();

    click("2번 문항 수정");
    const dialog = screen.getByRole("dialog", { name: "2번 문항 수정" });
    expect(within(dialog).getByRole("radio", { name: "단답형" })).toBeChecked();
    expect(within(dialog).getByLabelText("문항 내용")).toHaveValue("1기압에서 물이 끓는 온도는 몇 ℃인가?");
    expect(within(dialog).getByLabelText("정답")).toHaveValue("100");

    type("문항 내용", "물이 어는 온도는 몇 ℃인가?", within(dialog));
    type("정답", "0", within(dialog));
    fireEvent.click(within(dialog).getByRole("button", { name: "확인" }));

    expect(questionTexts()[1]).toEqual(["2", "단답형", "물이 어는 온도는 몇 ℃인가?"]);
    click("임시 저장");
    await screen.findByRole("status");
    expect(updateExam.mock.calls[0][1].questions[1]).toEqual({
      id: 32,
      type: "SHORT_ANSWER",
      content: "물이 어는 온도는 몇 ℃인가?",
      options: null,
      answer: "0",
    });
  });

  test("유형을 바꿨다 돌아와도 입력한 보기와 정답이 남아 있다", async () => {
    renderEdit();
    await loaded();

    click("1번 문항 수정");
    const dialog = screen.getByRole("dialog", { name: "1번 문항 수정" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "단답형" }));
    expect(within(dialog).queryByLabelText("1번 보기")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("radio", { name: "객관식" }));

    expect(within(dialog).getByLabelText("4번 보기")).toHaveValue("전기");
    expect(within(dialog).getByRole("radio", { name: "4번 보기를 정답으로" })).toBeChecked();
  });

  test("취소하면 문항이 바뀌지 않는다", async () => {
    renderEdit();
    await loaded();

    click("1번 문항 수정");
    type("문항 내용", "바뀐 내용");
    click("취소");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(questionTexts()[0][2]).toBe("물질의 세 가지 상태가 아닌 것은?");
  });

  test("문항을 삭제하면 번호가 다시 매겨진다", async () => {
    renderEdit();
    await loaded();

    click("1번 문항 삭제");
    expect(screen.getByRole("heading", { name: "문항 1개" })).toBeInTheDocument();
    expect(questionTexts()).toEqual([["1", "단답형", "1기압에서 물이 끓는 온도는 몇 ℃인가?"]]);
  });
});

describe("관리자 시험 편집: 임시 저장", () => {
  test("새 시험을 처음 저장하면 만들고 편집 주소로 바뀐다. 다음 저장은 수정으로 보낸다", async () => {
    renderEdit("/admin/exams/new");
    type("제목", "중1 수학 연습");

    click("임시 저장");
    expect(await screen.findByRole("status")).toHaveTextContent("임시 저장했어요");
    expect(createExam).toHaveBeenCalledWith({ title: "중1 수학 연습", startAt: null, endAt: null, questions: [] });
    expect(currentPath()).toBe("/admin/exams/1001/edit");
    // 주소만 바뀌고 입력 중인 화면은 그대로
    expect(screen.getByLabelText("제목")).toHaveValue("중1 수학 연습");
    expect(getExam).not.toHaveBeenCalled();

    type("제목", "중1 수학 연습 2");
    expect(screen.queryByRole("status")).not.toBeInTheDocument(); // 바뀐 뒤에는 저장 안내를 내린다
    click("임시 저장");
    await screen.findByRole("status");
    expect(createExam).toHaveBeenCalledTimes(1);
    expect(updateExam).toHaveBeenCalledWith("1001", expect.objectContaining({ title: "중1 수학 연습 2" }));
  });

  test("저장에 실패하면 오류를 보여준다", async () => {
    updateExam.mockRejectedValue(new ApiError(409, "EXAM_NOT_DRAFT", "공개된 시험은 수정할 수 없습니다."));
    renderEdit();
    await loaded();

    click("임시 저장");
    expect(await screen.findByRole("alert")).toHaveTextContent("공개된 시험은 수정할 수 없습니다.");
    expect(screen.getByRole("button", { name: "임시 저장" })).toBeEnabled();
  });

  test("저장하지 않은 변경이 있으면 창을 닫을 때 브라우저가 묻게 한다", async () => {
    renderEdit();
    await loaded();

    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);

    type("제목", "바뀐 제목");
    expect(leave()).toBe(true);

    click("임시 저장");
    await screen.findByRole("status");
    expect(leave()).toBe(false);
  });
});

describe("관리자 시험 편집: 공개하기", () => {
  test.each([
    ["제목이 비어 있으면", () => type("제목", "  "), "제목을 입력하세요."],
    ["시각이 비어 있으면", () => type("종료 시각", ""), "시작·종료 시각을 입력하세요."],
    ["시작 시각이 지났으면", () => type("시작 시각", "2000-01-01T10:00"), "시작 시각은 현재 이후여야 합니다."],
    ["종료가 시작보다 빠르면", () => type("종료 시각", "2099-12-10T09:00"), "종료 시각은 시작 시각 이후여야 합니다."],
    ["문항이 없으면", () => [1, 2].forEach(() => click("1번 문항 삭제")), "문항을 1개 이상 추가하세요."],
  ])("%s 확인 창을 열지 않고 알려 준다", async (_, change, message) => {
    renderEdit();
    await loaded();

    change();
    click("공개하기");
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("문항의 보기·정답이 비어 있으면 몇 번 문항인지 알려 준다", async () => {
    getExam.mockResolvedValue({
      ...DRAFT_EXAM,
      questions: [
        { ...DRAFT_EXAM.questions[0], answer: null },
        { ...DRAFT_EXAM.questions[1], answer: "" },
      ],
    });
    renderEdit();
    await loaded();

    click("공개하기");
    expect(screen.getByRole("alert")).toHaveTextContent("1번 문항의 정답을 선택하세요.");

    click("1번 문항 삭제");
    click("공개하기");
    expect(screen.getByRole("alert")).toHaveTextContent("1번 문항의 정답을 입력하세요.");
  });

  test("확인 창에서 공개하면 저장한 뒤 공개하고 현황 화면으로 간다", async () => {
    renderEdit();
    await loaded();

    click("공개하기");
    const dialog = screen.getByRole("dialog", { name: "시험을 공개할까요?" });
    expect(dialog).toHaveTextContent("중1 과학 단원평가");
    expect(dialog).toHaveTextContent("2099-12-10 10:00 ~ 2099-12-10 11:00");
    expect(dialog).toHaveTextContent("2개");

    fireEvent.click(within(dialog).getByRole("button", { name: "공개하기" }));
    expect(await screen.findByRole("heading", { name: "현황 화면" })).toBeInTheDocument();

    expect(updateExam).toHaveBeenCalledWith("3", expect.objectContaining({ questions: SAVED_QUESTIONS }));
    expect(publishExam).toHaveBeenCalledWith("3");
    // 저장이 먼저, 공개는 그다음
    expect(updateExam.mock.invocationCallOrder[0]).toBeLessThan(publishExam.mock.invocationCallOrder[0]);
    expect(currentPath()).toBe("/admin/exams/3");
  });

  test("새 시험은 만든 뒤 그 시험을 공개한다", async () => {
    renderEdit("/admin/exams/new");
    type("제목", "중1 수학 연습");
    type("시작 시각", "2099-12-10T10:00");
    type("종료 시각", "2099-12-10T11:00");
    click("문항 추가");
    type("문항 내용", "2 + 3 × 4의 값은?");
    fireEvent.click(screen.getByRole("radio", { name: "단답형" }));
    type("정답", "14");
    click("확인");

    click("공개하기");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "공개하기" }));

    expect(await screen.findByRole("heading", { name: "현황 화면" })).toBeInTheDocument();
    expect(createExam).toHaveBeenCalledTimes(1);
    expect(publishExam).toHaveBeenCalledWith("1001");
    expect(currentPath()).toBe("/admin/exams/1001");
  });

  test("공개에 실패하면 확인 창에 오류를 보여주고 다시 시도할 수 있다", async () => {
    publishExam.mockRejectedValue(new ApiError(400, "VALIDATION_ERROR", "시작 시각은 현재 이후여야 합니다."));
    renderEdit();
    await loaded();

    click("공개하기");
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "공개하기" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("시작 시각은 현재 이후여야 합니다.");
    expect(within(dialog).getByRole("button", { name: "공개하기" })).toBeEnabled();
    expect(screen.queryByRole("heading", { name: "현황 화면" })).not.toBeInTheDocument();
  });

  test("취소하면 공개하지 않는다", async () => {
    renderEdit();
    await loaded();

    click("공개하기");
    click("취소");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(updateExam).not.toHaveBeenCalled();
    expect(publishExam).not.toHaveBeenCalled();
  });
});
