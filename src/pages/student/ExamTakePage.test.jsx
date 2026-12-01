import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ExamTakePage from "./ExamTakePage";
import { ApiError } from "../../api/client";
import { getAnswers, getExam, getQuestions, saveAnswers, submitExam } from "../../api/studentExam";

// 서버 대신 응답을 직접 정한다
vi.mock("../../api/studentExam", () => ({
  getExam: vi.fn(),
  getQuestions: vi.fn(),
  getAnswers: vi.fn(),
  saveAnswers: vi.fn(),
  submitExam: vi.fn(),
}));

const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

const EXAM = {
  id: 1,
  title: "중2 수학 1단원 평가",
  status: "OPEN",
  startAt: iso(Date.now() - 10 * MIN),
  endAt: iso(Date.now() + 50 * MIN),
  questionCount: 3,
  attempt: { status: "IN_PROGRESS", submittedAt: null },
};

const QUESTIONS = [
  { id: 11, order: 1, type: "MULTIPLE_CHOICE", content: "다음 중 유리수가 아닌 것은?", options: ["0.5", "-3", "√2", "2/3"] },
  { id: 12, order: 2, type: "SHORT_ANSWER", content: "0.333…을 기약분수로 나타내면?", options: null },
  { id: 13, order: 3, type: "MULTIPLE_CHOICE", content: "(-2)³의 값은?", options: ["-8", "-6", "6", "8"] },
];

const NO_ANSWERS = { version: 0, answers: {}, savedAt: null };
const LOCAL_KEY = "answers:1";

// 완료 화면 자리 (자동 제출로 왔는지, 넘겨받은 답한 문항 수도 보여준다)
function DonePage() {
  const { state } = useLocation();
  return (
    <>
      <h1>제출 완료 화면</h1>
      {state?.autoSubmitted && <p>자동 제출됨</p>}
      <p data-testid="answered-count">{String(state?.answeredCount)}</p>
    </>
  );
}

// 완료 화면에 넘긴 답한 문항 수 (모르면 "undefined")
const passedAnsweredCount = () => screen.getByTestId("answered-count").textContent;

const renderTake = () =>
  render(
    <MemoryRouter initialEntries={["/exam/1/take"]}>
      <Routes>
        <Route path="/exam/:examId/take" element={<ExamTakePage />} />
        <Route path="/exam/:examId/wait" element={<h1>대기 화면</h1>} />
        <Route path="/exam/:examId/done" element={<DonePage />} />
        <Route path="/exam/join" element={<h1>시험 코드 입력</h1>} />
      </Routes>
    </MemoryRouter>,
  );

// 문항 본문 제목이 나타날 때까지 기다린다
const waitForQuestion = (content) => screen.findByRole("heading", { level: 2, name: content });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("user", JSON.stringify({ loginId: "student1", name: "김서준", role: "STUDENT" }));
  getExam.mockResolvedValue(EXAM);
  getQuestions.mockResolvedValue(QUESTIONS);
  getAnswers.mockResolvedValue(NO_ANSWERS);
  saveAnswers.mockImplementation((_, { version }) => Promise.resolve({ version, savedAt: new Date().toISOString() }));
  submitExam.mockImplementation(() => Promise.resolve({ submittedAt: new Date().toISOString() }));
});

describe("시험 응시", () => {
  test("제목, 남은 시간, 첫 문항과 문항 번호를 보여준다", async () => {
    renderTake();

    expect(await waitForQuestion("다음 중 유리수가 아닌 것은?")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "중2 수학 1단원 평가" })).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/^(49|50):\d\d$/);
    expect(screen.getByText("문항 1 / 3")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "1번 (미답)" })).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("button", { name: "3번 (미답)" })).toBeInTheDocument();
    expect(getQuestions).toHaveBeenCalledWith("1");
  });

  test("객관식 보기를 고르면 답함으로 바뀐다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));

    expect(screen.getByRole("radio", { name: /-3/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "1번 (답함)" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "문항 목록" })).toHaveTextContent("답함 1 · 미답 2 · 저장 실패 0");
  });

  test("단답형은 입력하면 답함, 지우면 다시 미답이 된다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");
    fireEvent.click(screen.getByRole("button", { name: "2번 (미답)" }));

    const input = screen.getByLabelText("답 입력");
    fireEvent.change(input, { target: { value: "1/3" } });
    expect(input).toHaveValue("1/3");
    expect(screen.getByRole("button", { name: "2번 (답함)" })).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByRole("button", { name: "2번 (미답)" })).toBeInTheDocument();
  });

  test("이전/다음으로 이동하고, 처음과 끝에서는 버튼이 비활성화된다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");
    expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.getByText("문항 2 / 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    expect(await waitForQuestion("(-2)³의 값은?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "이전" }));
    expect(screen.getByText("문항 2 / 3")).toBeInTheDocument();
  });

  test("다른 문항에 갔다 와도 고른 답이 유지된다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    fireEvent.click(screen.getByRole("button", { name: "3번 (미답)" }));
    fireEvent.click(screen.getByRole("button", { name: "1번 (답함)" }));

    expect(screen.getByRole("radio", { name: /-3/ })).toBeChecked();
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

// ---- 자동 저장·저장 실패 테스트에서 같이 쓰는 도우미 ----

// 실제로 기다리지 않도록 가짜 시계를 쓴다 (findBy 대기를 위해 시간은 계속 흐르게)
const useFakeClock = () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
};

// 가짜 시계를 ms만큼 앞으로 (그 사이 예약된 타이머·응답 처리까지)
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
const saveStatus = () => screen.getByRole("status");

// 단답형 문항(2번)으로 이동해서 입력칸을 돌려준다
const openShortAnswer = () => {
  fireEvent.click(screen.getByRole("button", { name: "2번 (미답)" }));
  return screen.getByLabelText("답 입력");
};

const networkError = () => new ApiError(0, "NETWORK_ERROR", "네트워크에 연결할 수 없습니다.");

describe("답안 자동 저장", () => {
  useFakeClock();

  test("객관식은 고르자마자 서버에 저장한다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    expect(saveStatus()).toHaveTextContent("저장 중…");
    expect(saveAnswers).toHaveBeenCalledWith("1", { version: 1, answers: { 11: 1 }, saveFailCount: 0 });

    await wait(0);
    expect(saveStatus()).toHaveTextContent(/^저장 완료 \d\d:\d\d:\d\d$/);
  });

  test("객관식을 저장하는 중에 다시 고르면, 끝난 뒤 마지막 답을 이어서 저장한다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    fireEvent.click(screen.getByRole("radio", { name: /0\.5/ }));
    expect(saveAnswers).toHaveBeenCalledTimes(1); // 요청을 겹쳐 보내지 않는다

    await wait(0);
    expect(saveAnswers).toHaveBeenCalledTimes(2);
    expect(saveAnswers).toHaveBeenLastCalledWith("1", { version: 2, answers: { 11: 0 }, saveFailCount: 0 });
    expect(saveStatus()).toHaveTextContent("저장 완료");
  });

  test("단답형은 입력이 멈추고 2초가 지나면 서버에 저장한다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.change(openShortAnswer(), { target: { value: "1/3" } });
    expect(saveStatus()).toHaveTextContent("저장 대기 중");

    await wait(1900);
    expect(saveAnswers).not.toHaveBeenCalled();

    await wait(100);
    expect(saveAnswers).toHaveBeenCalledWith("1", { version: 1, answers: { 12: "1/3" }, saveFailCount: 0 });
    expect(saveStatus()).toHaveTextContent(/^저장 완료 \d\d:\d\d:\d\d$/);
  });

  test("단답형은 입력칸을 벗어나면 기다리지 않고 바로 저장한다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    const input = openShortAnswer();
    fireEvent.change(input, { target: { value: "1/3" } });
    fireEvent.blur(input);
    expect(saveAnswers).toHaveBeenCalledWith("1", { version: 1, answers: { 12: "1/3" }, saveFailCount: 0 });

    await wait(0);
    expect(saveStatus()).toHaveTextContent("저장 완료");
    await wait(2000);
    expect(saveAnswers).toHaveBeenCalledTimes(1); // 예약돼 있던 저장은 취소돼서 또 보내지 않는다
  });

  test("바꾼 답이 없으면 입력칸을 벗어나도 저장하지 않는다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.blur(openShortAnswer());
    await wait(0);
    expect(saveAnswers).not.toHaveBeenCalled();
  });

  test("단답형을 연달아 입력하면 마지막 입력 기준으로 한 번만 저장한다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    const input = openShortAnswer();
    fireEvent.change(input, { target: { value: "8" } });
    await wait(1000);
    fireEvent.change(input, { target: { value: "1/3" } });
    await wait(2000);

    expect(saveAnswers).toHaveBeenCalledTimes(1);
    expect(saveAnswers).toHaveBeenCalledWith("1", { version: 2, answers: { 12: "1/3" }, saveFailCount: 0 });
  });

  test("입력하면 서버 저장 전에 이 브라우저에 바로 보관한다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.change(openShortAnswer(), { target: { value: "1/3" } });

    expect(JSON.parse(localStorage.getItem(LOCAL_KEY))).toEqual({ loginId: "student1", version: 1, answers: { 12: "1/3" } });
    expect(saveAnswers).not.toHaveBeenCalled();
  });

  test("서버에 저장된 답안을 복원한다", async () => {
    getAnswers.mockResolvedValue({ version: 3, answers: { 11: 1, 12: "1/3" }, savedAt: new Date().toISOString() });
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    expect(screen.getByRole("radio", { name: /-3/ })).toBeChecked();
    expect(screen.getByRole("navigation", { name: "문항 목록" })).toHaveTextContent("답함 2 · 미답 1 · 저장 실패 0");
    expect(saveStatus()).toHaveTextContent(/^저장 완료 \d\d:\d\d:\d\d$/);
    expect(saveAnswers).not.toHaveBeenCalled();
  });

  test("이 브라우저의 답안이 더 최신이면 그 답안을 복원하고 바로 서버에 저장한다", async () => {
    getAnswers.mockResolvedValue({ version: 3, answers: { 11: 1 }, savedAt: new Date().toISOString() });
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ loginId: "student1", version: 5, answers: { 11: 2 } }));
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    expect(screen.getByRole("radio", { name: /√2/ })).toBeChecked();
    await wait(0);
    expect(saveAnswers).toHaveBeenCalledWith("1", { version: 5, answers: { 11: 2 }, saveFailCount: 0 });
  });

  test("같은 브라우저에 남은 다른 학생의 답안은 무시한다", async () => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ loginId: "student2", version: 9, answers: { 11: 3 } }));
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    expect(screen.getByRole("radio", { name: /2\/3/ })).not.toBeChecked();
    expect(screen.getByRole("navigation", { name: "문항 목록" })).toHaveTextContent("답함 0 · 미답 3 · 저장 실패 0");
    await wait(0);
    expect(saveAnswers).not.toHaveBeenCalled();
  });

  test("저장을 기다리는 중에 화면을 떠나면 바로 저장한다", async () => {
    const { unmount } = renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.change(openShortAnswer(), { target: { value: "1/3" } });
    unmount(); // 다른 화면으로 이동한 것처럼

    expect(saveAnswers).toHaveBeenCalledWith("1", { version: 1, answers: { 12: "1/3" }, saveFailCount: 0 });
  });
});

describe("저장 실패 대비", () => {
  useFakeClock();
  afterEach(() => {
    vi.restoreAllMocks(); // navigator.onLine 흉내 되돌리기
  });

  // 인터넷 연결 상태 흉내 (브라우저가 online/offline 이벤트를 보내는 것처럼)
  const setOnline = (online) => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
    act(() => {
      window.dispatchEvent(new Event(online ? "online" : "offline"));
    });
  };

  test("네트워크 오류로 저장에 실패하면 '저장 실패 · 재시도 중'을 보여주고 1초 뒤 다시 저장한다", async () => {
    saveAnswers.mockRejectedValueOnce(networkError());
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    await wait(0);
    expect(saveStatus()).toHaveTextContent("저장 실패 · 재시도 중");

    await wait(900);
    expect(saveAnswers).toHaveBeenCalledTimes(1);

    await wait(100);
    expect(saveAnswers).toHaveBeenCalledTimes(2);
    expect(saveAnswers).toHaveBeenLastCalledWith("1", { version: 1, answers: { 11: 1 }, saveFailCount: 1 });
    expect(saveStatus()).toHaveTextContent("저장 완료");
  });

  test("실패가 이어지면 1초, 2초, 4초로 점점 오래 기다렸다 다시 시도한다", async () => {
    saveAnswers.mockRejectedValueOnce(networkError()).mockRejectedValueOnce(networkError()).mockRejectedValueOnce(networkError());
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    await wait(0);
    expect(saveAnswers).toHaveBeenCalledTimes(1);

    await wait(1000);
    expect(saveAnswers).toHaveBeenCalledTimes(2);

    await wait(1900);
    expect(saveAnswers).toHaveBeenCalledTimes(2);
    await wait(100);
    expect(saveAnswers).toHaveBeenCalledTimes(3);

    await wait(3900);
    expect(saveAnswers).toHaveBeenCalledTimes(3);
    await wait(100);
    expect(saveAnswers).toHaveBeenCalledTimes(4);
    expect(saveAnswers).toHaveBeenLastCalledWith("1", { version: 1, answers: { 11: 1 }, saveFailCount: 3 });
    expect(saveStatus()).toHaveTextContent("저장 완료");
  });

  test("재시도를 기다리는 중에 답을 바꾸면 기다리지 않고 바로 저장한다 (실패 횟수도 함께)", async () => {
    saveAnswers.mockRejectedValueOnce(networkError());
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    await wait(0);
    fireEvent.click(screen.getByRole("radio", { name: /0\.5/ }));
    await wait(0);

    expect(saveAnswers).toHaveBeenLastCalledWith("1", { version: 2, answers: { 11: 0 }, saveFailCount: 1 });
    expect(saveStatus()).toHaveTextContent("저장 완료");
    await wait(5000);
    expect(saveAnswers).toHaveBeenCalledTimes(2); // 걸려 있던 재시도는 취소됐다
  });

  test("다시 보내도 안 되는 실패(시험 종료)는 '저장 실패'만 보여주고 재시도하지 않는다", async () => {
    saveAnswers.mockRejectedValueOnce(new ApiError(409, "EXAM_CLOSED", "시험 시간이 끝났습니다."));
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    await wait(0);
    expect(saveStatus()).toHaveTextContent(/^저장 실패$/);

    await wait(60000);
    expect(saveAnswers).toHaveBeenCalledTimes(1);
  });

  test("서버에 저장하지 못한 문항은 네비게이터에 '저장 실패'로 표시하고, 저장되면 '답함'으로 바뀐다", async () => {
    getAnswers.mockResolvedValue({ version: 1, answers: { 12: "1/3" }, savedAt: new Date().toISOString() });
    saveAnswers.mockRejectedValueOnce(networkError());
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    await wait(0);
    expect(screen.getByRole("button", { name: "1번 (저장 실패)" })).toHaveClass("is-failed");
    expect(screen.getByRole("button", { name: "2번 (답함)" })).not.toHaveClass("is-failed"); // 이미 서버에 있는 답
    expect(screen.getByRole("button", { name: "3번 (미답)" })).toBeInTheDocument();
    // 요약도 버튼 색과 같은 기준으로 센다 (저장 실패한 문항은 답함에 넣지 않는다)
    const nav = screen.getByRole("navigation", { name: "문항 목록" });
    expect(nav).toHaveTextContent("답함 1 · 미답 1 · 저장 실패 1");

    await wait(1000);
    expect(screen.getByRole("button", { name: "1번 (답함)" })).not.toHaveClass("is-failed");
    expect(nav).toHaveTextContent("답함 2 · 미답 1 · 저장 실패 0");
  });

  test("인터넷이 끊기면 안내 배너를 보여주고, 다시 연결되면 배너를 숨기고 바로 저장한다", async () => {
    saveAnswers.mockRejectedValue(networkError()); // 끊겨 있는 동안은 계속 실패
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    setOnline(false);
    expect(screen.getByRole("alert")).toHaveTextContent("네트워크 연결이 끊겼어요");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    await wait(1000); // 첫 시도 + 1초 뒤 재시도 모두 실패 → 다음 재시도는 2초 뒤
    expect(saveAnswers).toHaveBeenCalledTimes(2);

    saveAnswers.mockImplementation((_, { version }) => Promise.resolve({ version, savedAt: new Date().toISOString() }));
    setOnline(true);
    await wait(0);
    expect(saveAnswers).toHaveBeenCalledTimes(3); // 2초를 기다리지 않고 바로
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(saveStatus()).toHaveTextContent("저장 완료");
  });

  test("다른 곳에서 더 최신 답안을 저장했으면(STALE_VERSION) 서버 version 다음 번호로 지금 답안을 다시 저장한다", async () => {
    saveAnswers.mockRejectedValueOnce(new ApiError(409, "STALE_VERSION", "더 최신 답안이 이미 저장되어 있습니다."));
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");
    getAnswers.mockResolvedValue({ version: 7, answers: { 12: "443" }, savedAt: new Date().toISOString() });

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    await wait(0);

    expect(saveAnswers).toHaveBeenLastCalledWith("1", { version: 8, answers: { 11: 1 }, saveFailCount: 0 });
    expect(saveStatus()).toHaveTextContent("저장 완료");
    expect(JSON.parse(localStorage.getItem(LOCAL_KEY)).version).toBe(8);
  });

  test("재시도를 기다리는 중에 화면을 떠나면 한 번 더 저장해 보고, 그 뒤로는 재시도하지 않는다", async () => {
    saveAnswers.mockRejectedValue(networkError());
    const { unmount } = renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));
    await wait(0);
    unmount(); // 다른 화면으로 이동한 것처럼
    await wait(0);
    expect(saveAnswers).toHaveBeenCalledTimes(2);

    await wait(60000);
    expect(saveAnswers).toHaveBeenCalledTimes(2);
  });
});

describe("최종 제출", () => {
  useFakeClock();

  const openConfirm = () => {
    fireEvent.click(screen.getByRole("button", { name: "최종 제출" }));
    return screen.getByRole("dialog", { name: "답안을 제출할까요?" });
  };

  test("최종 제출을 누르면 미답 수와 '제출 후 수정 불가' 안내를 보여주고, 계속 풀기를 누르면 닫힌다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");
    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));

    const dialog = openConfirm();
    expect(dialog).toHaveTextContent("아직 답하지 않은 문항이 2개 있어요. (2번, 3번)");
    expect(dialog).toHaveTextContent("제출 후에는 답안을 수정할 수 없어요.");

    fireEvent.click(screen.getByRole("button", { name: "계속 풀기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(submitExam).not.toHaveBeenCalled();
  });

  test("모든 문항에 답했으면 그렇게 알려주고, Esc 키로도 닫힌다", async () => {
    getAnswers.mockResolvedValue({ version: 3, answers: { 11: 1, 12: "1/3", 13: 1 }, savedAt: new Date().toISOString() });
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    expect(openConfirm()).toHaveTextContent("모든 문항에 답했어요.");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("제출하기를 누르면 가장 최근 답안을 제출하고 완료 화면으로 이동한다", async () => {
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");
    fireEvent.change(openShortAnswer(), { target: { value: "1/3" } }); // 아직 서버에 저장 전

    openConfirm();
    fireEvent.click(screen.getByRole("button", { name: "제출하기" }));

    expect(await screen.findByRole("heading", { name: "제출 완료 화면" })).toBeInTheDocument();
    expect(submitExam).toHaveBeenCalledWith("1", { version: 1, answers: { 12: "1/3" } });
    expect(passedAnsweredCount()).toBe("1"); // 제출한 답안 기준 답한 문항 수를 넘긴다
    expect(localStorage.getItem(LOCAL_KEY)).toBeNull(); // 제출했으니 보관본은 지운다
    await wait(3000);
    expect(saveAnswers).not.toHaveBeenCalled(); // 예약돼 있던 자동 저장은 취소됐다
  });

  test("제출에 실패하면 창에 이유를 보여주고, 다시 누르면 다시 제출한다", async () => {
    submitExam.mockRejectedValueOnce(networkError());
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    const dialog = openConfirm();
    fireEvent.click(screen.getByRole("button", { name: "제출하기" }));
    expect(screen.getByRole("button", { name: "제출 중..." })).toBeDisabled();
    await wait(0);
    expect(dialog).toHaveTextContent("인터넷 연결이 끊겨 제출하지 못했어요.");

    fireEvent.click(screen.getByRole("button", { name: "제출하기" }));
    expect(await screen.findByRole("heading", { name: "제출 완료 화면" })).toBeInTheDocument();
    expect(submitExam).toHaveBeenCalledTimes(2);
  });

  test("이미 제출된 시험이면(다른 탭 등) 완료 화면으로 이동한다", async () => {
    submitExam.mockRejectedValueOnce(new ApiError(409, "ALREADY_SUBMITTED", "이미 제출한 시험입니다."));
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    openConfirm();
    fireEvent.click(screen.getByRole("button", { name: "제출하기" }));
    expect(await screen.findByRole("heading", { name: "제출 완료 화면" })).toBeInTheDocument();
    expect(passedAnsweredCount()).toBe("undefined"); // 서버에 어떤 답안이 제출됐는지 모르니 넘기지 않는다
  });
});

describe("시간 종료", () => {
  useFakeClock();

  // 2초 뒤에 끝나는 시험
  beforeEach(() => {
    getExam.mockResolvedValue({ ...EXAM, endAt: iso(Date.now() + 2000) });
  });

  test("시간이 끝나면 입력을 잠그고 지금 답안을 자동으로 제출한 뒤 완료 화면으로 이동한다", async () => {
    let finishSubmit;
    submitExam.mockImplementation(() => new Promise((resolve) => (finishSubmit = resolve)));
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");
    fireEvent.click(screen.getByRole("radio", { name: /-3/ }));

    await wait(2500);
    expect(screen.getByRole("dialog", { name: "시험 시간이 끝났어요" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /0\.5/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "최종 제출" })).toBeDisabled();
    expect(submitExam).toHaveBeenCalledWith("1", { version: 1, answers: { 11: 1 } });

    await act(async () => finishSubmit({ submittedAt: new Date().toISOString() }));
    expect(await screen.findByRole("heading", { name: "제출 완료 화면" })).toBeInTheDocument();
    expect(screen.getByText("자동 제출됨")).toBeInTheDocument();
    expect(passedAnsweredCount()).toBe("1");
  });

  test("자동 제출에 실패하면 다시 시도하고, 서버가 이미 마감했으면(EXAM_CLOSED) 완료 화면으로 이동한다", async () => {
    submitExam
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(new ApiError(409, "EXAM_CLOSED", "제출 가능 시간이 지났습니다."));
    renderTake();
    await waitForQuestion("다음 중 유리수가 아닌 것은?");

    await wait(2500);
    expect(screen.getByRole("dialog", { name: "시험 시간이 끝났어요" })).toHaveTextContent("다시 시도하는 중이에요");
    expect(submitExam).toHaveBeenCalledTimes(1);

    await wait(1000);
    expect(submitExam).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("heading", { name: "제출 완료 화면" })).toBeInTheDocument();
    expect(passedAnsweredCount()).toBe("undefined"); // 서버가 마지막 저장 답안으로 마감했다
  });
});
