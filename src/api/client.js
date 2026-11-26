import { getJSON, STORAGE_KEYS } from "../utils/storage";
import { mockRequest } from "./mock";

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "";
// 요청 때마다 읽는다 (테스트에서 바꿀 수 있도록)
const isMockEnabled = () => import.meta.env.VITE_USE_MOCK === "true";

// 서버 응답 에러를 화면에서 구분하기 쉽게 status + code로 통일
export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message || code);
    this.status = status; // HTTP 상태 (0 = 네트워크 오류)
    this.code = code; // 서버 에러 코드 (예: "INVALID_CREDENTIALS")
    this.details = details; // VALIDATION_ERROR면 필드별 메시지 { title: "...", ... }
  }
}

// 401(토큰 없음·만료) 시 실행할 함수. App이 로그아웃 처리를 등록한다.
// 로그인 요청의 401은 "아이디/비밀번호 틀림"이라 제외한다.
const LOGIN_PATH = "/api/auth/login";
let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

// 백엔드는 모든 응답을 공통 형식으로 감싼다 (mock도 같은 형식)
//   성공: { isSuccess: true,  code: "OK",          message, result }
//   실패: { isSuccess: false, code: "EXAM_CLOSED", message, result? }
// 공통 형식이 아닌 응답(게이트웨이 502·503 HTML 등)은 body가 null로 들어온다.
function toError(path, status, body) {
  if (status === 401 && path !== LOGIN_PATH) onUnauthorized?.();
  if (!body?.code) {
    return status >= 500
      ? new ApiError(status, "SERVER_ERROR", "서버에 일시적인 문제가 있습니다.")
      : new ApiError(status, "HTTP_ERROR", `요청을 처리하지 못했습니다. (${status})`);
  }
  return new ApiError(status, body.code, body.message, body.result ?? null);
}

// 서버에 닿지 못한 요청 (인터넷 끊김 등)
const networkError = () => new ApiError(0, "NETWORK_ERROR", "네트워크에 연결할 수 없습니다.");

// 성공 응답에서 화면이 쓸 데이터(result)만 꺼낸다. result가 없는 응답은 null
function unwrap(body) {
  return body?.result ?? null;
}

// 서버 시각 - 클라이언트 시각 (ms). 응답의 Date 헤더로 갱신한다.
let serverTimeOffset = 0;
export const getServerTimeOffset = () => serverTimeOffset;
export const serverNow = () => Date.now() + serverTimeOffset;

function updateServerTime(dateHeader) {
  const t = Date.parse(dateHeader);
  if (!Number.isNaN(t)) serverTimeOffset = t - Date.now();
}

export async function request(method, path, body) {
  const user = getJSON(STORAGE_KEYS.USER);

  if (isMockEnabled()) {
    // 브라우저가 오프라인이면 mock도 네트워크 오류로 (개발자 도구 Network → Offline으로 저장 실패를 확인할 수 있게)
    if (!navigator.onLine) throw networkError();
    const res = await mockRequest(method, path, body, user?.accessToken);
    updateServerTime(res.headers.date);
    if (res.status >= 400) throw toError(path, res.status, res.body);
    return unwrap(res.body);
  }

  const headers = { "Content-Type": "application/json" };
  if (user?.accessToken) headers.Authorization = `Bearer ${user.accessToken}`;

  let res;
  try {
    res = await fetch(BASE_URL + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw networkError();
  }

  updateServerTime(res.headers.get("Date"));

  const resBody = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw toError(path, res.status, resBody);
  return unwrap(resBody);
}

export const api = {
  get: (path) => request("GET", path),
  post: (path, body) => request("POST", path, body),
  put: (path, body) => request("PUT", path, body),
  delete: (path) => request("DELETE", path),
};
