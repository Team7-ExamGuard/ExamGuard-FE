import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ApiError, api, getServerTimeOffset, setUnauthorizedHandler } from "./client";

// 실제 서버 모드: fetch를 가짜로 바꿔 백엔드 응답 형식을 흉내 낸다
const response = (status, body, headers = {}) =>
  new Response(body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

const success = (result) => ({ isSuccess: true, code: "OK", message: "요청에 성공했습니다.", result });
const failure = (code, message, result) => ({ isSuccess: false, code, message, ...(result && { result }) });

// 실패할 요청의 ApiError를 꺼낸다
const errorOf = (promise) => promise.then(() => null, (e) => e);

beforeEach(() => {
  vi.stubEnv("VITE_USE_MOCK", "false");
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setUnauthorizedHandler(null);
});

describe("성공 응답", () => {
  test("공통 형식에서 result만 꺼내 돌려준다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(200, success({ examId: 1, attemptStatus: "WAITING" }))));
    await expect(api.post("/api/student/exams/join", { code: "OPEN01" })).resolves.toEqual({
      examId: 1,
      attemptStatus: "WAITING",
    });
  });

  test("result가 없는 응답은 null", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(200, { isSuccess: true, code: "OK", message: "요청에 성공했습니다." })));
    await expect(api.post("/api/admin/exams/1/close")).resolves.toBeNull();
  });

  test("Date 헤더로 서버 시각 차이를 갱신한다", async () => {
    const serverTime = new Date(Date.now() + 60_000).toUTCString();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(200, success([]), { Date: serverTime })));
    await api.get("/api/admin/exams");
    expect(getServerTimeOffset()).toBeGreaterThan(55_000);
  });

  test("로그인 토큰이 있으면 Authorization 헤더를 붙인다", async () => {
    localStorage.setItem("user", JSON.stringify({ accessToken: "token-123" }));
    const fetchMock = vi.fn().mockResolvedValue(response(200, success([])));
    vi.stubGlobal("fetch", fetchMock);
    await api.get("/api/admin/exams");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer token-123");
  });
});

describe("실패 응답", () => {
  test("서버 에러 코드와 메시지를 ApiError로", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(409, failure("EXAM_CLOSED", "이미 종료된 시험입니다."))));
    const e = await errorOf(api.post("/api/student/exams/join", { code: "DONE01" }));
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 409, code: "EXAM_CLOSED", message: "이미 종료된 시험입니다." });
  });

  test("VALIDATION_ERROR의 필드별 메시지는 details로", async () => {
    const fields = { title: "제목은 200자 이하로 입력해 주세요." };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(400, failure("VALIDATION_ERROR", "입력값이 올바르지 않습니다.", fields))));
    const e = await errorOf(api.put("/api/admin/exams/1", {}));
    expect(e).toMatchObject({ status: 400, code: "VALIDATION_ERROR", details: fields });
  });

  test("공통 형식이 아닌 5xx(게이트웨이 HTML 등)는 SERVER_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(502, "<html>Bad Gateway</html>", { "Content-Type": "text/html" })));
    const e = await errorOf(api.get("/api/admin/exams"));
    expect(e).toMatchObject({ status: 502, code: "SERVER_ERROR" });
  });

  test("네트워크 오류는 status 0, NETWORK_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const e = await errorOf(api.get("/api/admin/exams"));
    expect(e).toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });

  test("401이면 로그아웃 처리 함수를 부르고, 로그인 요청의 401은 부르지 않는다", async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(response(401, failure("UNAUTHORIZED", "로그인이 필요합니다.")))));

    await errorOf(api.post("/api/auth/login", { loginId: "admin", password: "x" }));
    expect(onUnauthorized).not.toHaveBeenCalled();

    await errorOf(api.get("/api/admin/exams"));
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});

describe("mock 모드", () => {
  test("브라우저가 오프라인이면 mock도 네트워크 오류 (저장 실패를 화면에서 확인할 수 있게)", async () => {
    vi.stubEnv("VITE_USE_MOCK", "true");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);

    const e = await errorOf(api.get("/api/student/exams/1"));
    expect(e).toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });
});
