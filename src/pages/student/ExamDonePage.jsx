import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { getExam } from "../../api/studentExam";
import ErrorMessage from "../../components/ErrorMessage";
import successIcon from "../../assets/icons/success.svg";
import { formatFullDateTime } from "../../utils/format";

// 제출 완료: 시험 제목, 제출 시각, 답한 문항 수, 다른 시험으로 돌아가는 버튼
export default function ExamDonePage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  // 응시 화면에서 제출하고 왔으면 { answeredCount, autoSubmitted(시간이 끝나 자동 제출) }
  // 다른 경로로 왔거나 서버가 마감 처리해 제출한 답안을 모르면 answeredCount가 없다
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

  if (error) {
    return (
      <main className="wait">
        <div className="card wait-error">
          <ErrorMessage>{error}</ErrorMessage>
          <Link to="/exam/join" className="btn btn-primary btn-block">
            다른 시험 코드 입력
          </Link>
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
  const answeredCount = state?.answeredCount;

  return (
    <main className="done-page">
      <div className="card done">
        <img src={successIcon} width="72" height="72" alt="" />
        <div className="done-title">
          <h1>제출이 완료됐어요</h1>
          <p>{exam.title}</p>
        </div>

        {state?.autoSubmitted && <p className="notice">시험 시간이 끝나 자동으로 제출됐어요.</p>}

        <dl className="done-info">
          <div>
            <dt>제출 시각</dt>
            <dd>{submittedAt ? formatFullDateTime(submittedAt) : "—"}</dd>
          </div>
          {typeof answeredCount === "number" && (
            <div>
              <dt>답한 문항</dt>
              <dd>
                {answeredCount} / {exam.questionCount}
              </dd>
            </div>
          )}
        </dl>

        <p className="done-note">제출한 답안은 수정할 수 없어요.</p>

        <Link to="/exam/join" className="btn btn-ghost btn-block">
          다른 시험 코드 입력
        </Link>
      </div>
    </main>
  );
}
