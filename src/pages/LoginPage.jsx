import { useState } from "react";
import { login } from "../api/auth";
import ErrorMessage from "../components/ErrorMessage";
import Logo from "../components/Logo";

// notice: 로그인 화면 진입 사유 안내 (예: 세션 만료)
export default function LoginPage({ onLogin, notice }) {
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!loginId || !password) {
      setError("아이디와 비밀번호를 입력하세요.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const user = await login(loginId, password);
      // 로그인되면 App의 GuestOnly가 role별 홈으로 보낸다.
      // 학생은 항상 /exam/join (응시 중이던 시험도 코드 재입력으로 복귀)
      onLogin(user);
    } catch (err) {
      setError(err.message || "로그인에 실패했습니다.");
      setLoading(false);
    }
  };

  return (
    <main className="login">
      <form className="card login-card" onSubmit={handleSubmit}>
        <Logo />
        <div className="card-title">
          <h1>로그인</h1>
          <p>시험 응시를 위해 아이디와 비밀번호를 입력하세요.</p>
        </div>
        {notice && !error && <p className="notice" role="status">{notice}</p>}
        <label className="field">
          아이디
          <input
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="아이디를 입력하세요"
            autoComplete="username"
            autoFocus
          />
        </label>
        <label className="field">
          비밀번호
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="비밀번호를 입력하세요"
            autoComplete="current-password"
          />
        </label>
        <ErrorMessage>{error}</ErrorMessage>
        <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
          {loading ? "로그인 중..." : "로그인"}
        </button>
        {import.meta.env.VITE_USE_MOCK === "true" && (
          <p className="hint">mock 계정: student1 / 1234, admin / 1234</p>
        )}
      </form>
      <p className="login-tagline">접속이 몰리거나 장애가 나도 답안을 지키는 온라인 시험 플랫폼</p>
    </main>
  );
}
