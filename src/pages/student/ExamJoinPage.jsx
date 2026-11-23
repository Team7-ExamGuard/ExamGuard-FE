import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { joinExam } from "../../api/studentExam";

// 입장 실패 사유별 안내 (서버 에러 코드 기준)
const JOIN_ERRORS = {
  EXAM_NOT_FOUND: "존재하지 않는 시험 코드입니다. 코드를 다시 확인하세요.",
  EXAM_NOT_PUBLISHED: "아직 공개되지 않은 시험입니다. 공개된 뒤 다시 입장하세요.",
  EXAM_CLOSED: "이미 종료된 시험입니다.",
  ALREADY_SUBMITTED: "이미 제출한 시험입니다. 제출한 시험은 다시 응시할 수 없습니다.",
};

// 학생 홈: 시험 코드를 입력해 입장한다.
// 응시 중이던 시험도 코드를 다시 입력해서 돌아온다 (attemptStatus로 대기/응시 화면 분기)
export default function ExamJoinPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError("시험 코드를 입력하세요.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { examId, attemptStatus } = await joinExam(trimmed);
      // IN_PROGRESS: 이미 문항을 받은 시험 → 바로 응시 화면
      // WAITING: 대기 화면 (이미 시작된 시험이면 대기 화면이 응시 화면으로 넘긴다)
      navigate(attemptStatus === "IN_PROGRESS" ? `/exam/${examId}/take` : `/exam/${examId}/wait`);
    } catch (err) {
      setError(JOIN_ERRORS[err.code] || err.message || "입장에 실패했습니다.");
      setLoading(false);
    }
  };

  return (
    <main className="join">
      <form className="card join-card" onSubmit={handleSubmit}>
        <h1>시험 코드 입력</h1>
        <p className="hint">선생님께 받은 시험 코드를 입력하세요.</p>
        <label>
          시험 코드
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="예: AB12CD"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            autoFocus
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? "입장 중..." : "입장"}
        </button>
        {import.meta.env.VITE_USE_MOCK === "true" && (
          <p className="hint">mock 코드: OPEN01(진행 중), WAIT01(시작 전), DONE01(종료)</p>
        )}
      </form>
    </main>
  );
}
