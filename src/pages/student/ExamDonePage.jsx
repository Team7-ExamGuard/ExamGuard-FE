import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { getExam } from "../../api/studentExam";
import ErrorMessage from "../../components/ErrorMessage";
import { formatDateTime } from "../../utils/format";

// 제출 완료: 시험 제목, 제출 시각, 다른 시험으로 돌아가는 버튼
export default function ExamDonePage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  // 응시 화면에서 시간이 끝나 자동 제출하고 왔으면 { autoSubmitted: true }
  const { state } = useLocation();
  const [exam, setExam] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    getExam(examId).then(
      (data) => {
        if (cancelled) return;
        // 아직 제출하지 않았으면 (주소를 직접 입력한 경우 등) 응시·대기 화면으로
        const status = data.attempt?.status;
        if (status === "IN_PROGRESS") return navigate(`/exam/${examId}/take`, { replace: true });
        if (status === "WAITING") return navigate(`/exam/${examId}/wait`, { replace: true });
        setExam(data);
      },
      (err) => {
        if (cancelled) return;
        setError(err.code === "EXAM_NOT_FOUND" ? "입장하지 않은 시험입니다." : err.message);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [examId, navigate]);

  const backToJoin = (
    <Link to="/exam/join" className="btn btn-primary btn-block">
      다른 시험 코드 입력하기
    </Link>
  );

  if (error) {
    return (
      <main className="wait">
        <div className="card wait-error">
          <ErrorMessage>{error}</ErrorMessage>
          {backToJoin}
        </div>
      </main>
    );
  }

  if (!exam) {
    return (
      <main className="wait">
        <p className="hint">불러오는 중...</p>
      </main>
    );
  }

  const submittedAt = exam.attempt?.submittedAt;

  return (
    <main className="wait">
      <div className="card done">
        <div className="card-title">
          <h1>제출 완료</h1>
          <p>{exam.title} 답안이 제출됐어요.</p>
        </div>

        {state?.autoSubmitted && <p className="notice">시험 시간이 끝나 자동으로 제출됐어요.</p>}

        <dl className="done-info">
          <dt>제출 시각</dt>
          <dd>{submittedAt ? formatDateTime(submittedAt) : "-"}</dd>
        </dl>

        {backToJoin}
      </div>
    </main>
  );
}
