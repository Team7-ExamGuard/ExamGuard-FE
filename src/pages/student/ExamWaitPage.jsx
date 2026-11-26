import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { serverNow } from "../../api/client";
import { getExam, getQuestions } from "../../api/studentExam";
import ErrorMessage from "../../components/ErrorMessage";
import StatusBadge from "../../components/StatusBadge";
import { formatClock, formatRemaining } from "../../utils/format";

const RESYNC_MS = 30 * 1000; // 시험 정보 재동기화 간격 (시작 시각 변경 대비)
const RETRY_MS = 1500; // 시작 시각이 됐는데 서버가 아직 403이면 다시 요청하는 간격
const TICK_MS = 250; // 카운트다운 갱신 간격 (1초보다 짧게 해서 초가 건너뛰지 않게)

// 시험 대기: 시작 시각까지 서버 시각 기준으로 카운트다운하고, 0초가 되면 문항을 받아 응시 화면으로 이동
export default function ExamWaitPage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const [exam, setExam] = useState(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(serverNow);
  const loadedRef = useRef(false); // 시험 정보를 한 번이라도 받았는지

  const goTake = useCallback(() => navigate(`/exam/${examId}/take`, { replace: true }), [navigate, examId]);
  const goDone = useCallback(() => navigate(`/exam/${examId}/done`, { replace: true }), [navigate, examId]);

  // 시험 정보 불러오기 (처음 + 30초마다) + 카운트다운 시계
  useEffect(() => {
    let cancelled = false;

    const handleExam = (data) => {
      if (cancelled) return;
      if (data.attempt?.status === "SUBMITTED") return goDone();
      if (data.attempt?.status === "IN_PROGRESS") return goTake(); // 이미 문항을 받은 시험
      if (data.status === "CLOSED") return setError("이미 종료된 시험입니다.");
      loadedRef.current = true;
      setExam(data);
    };
    const handleError = (err) => {
      // 처음 불러오기에 실패했을 때만 오류 표시 (재동기화 실패는 다음 주기에 다시 시도)
      if (cancelled || loadedRef.current) return;
      setError(err.code === "EXAM_NOT_FOUND" ? "입장하지 않은 시험입니다." : err.message);
    };
    const load = () => getExam(examId).then(handleExam, handleError);

    load();
    const resync = setInterval(load, RESYNC_MS);
    const tick = setInterval(() => setNow(serverNow()), TICK_MS);
    return () => {
      cancelled = true;
      clearInterval(resync);
      clearInterval(tick);
    };
  }, [examId, goDone, goTake]);

  const remainingMs = exam ? Date.parse(exam.startAt) - now : null;
  // 0초가 됐거나 이미 시작된 시험이면 시작 (한 번 true가 되면 계속 true)
  const shouldStart = Boolean(exam && !error && (remainingMs <= 0 || exam.status === "OPEN"));

  // 문항을 받으면 응시 화면으로. 서버가 아직 시작 전(403)이거나 네트워크 오류면 잠시 뒤 다시 요청
  useEffect(() => {
    if (!shouldStart) return;
    let cancelled = false;
    let retryTimer;

    const tryStart = () =>
      getQuestions(examId).then(
        () => !cancelled && goTake(),
        (err) => {
          if (cancelled) return;
          if (err.code === "ALREADY_SUBMITTED") return goDone();
          if (err.code === "EXAM_CLOSED") return setError("이미 종료된 시험입니다.");
          retryTimer = setTimeout(tryStart, RETRY_MS);
        },
      );

    tryStart();
    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
    };
  }, [shouldStart, examId, goDone, goTake]);

  if (error) {
    return (
      <main className="wait">
        <div className="card wait-error">
          <ErrorMessage>{error}</ErrorMessage>
          <Link to="/exam/join" className="btn btn-primary btn-block">
            다른 시험 코드 입력하기
          </Link>
        </div>
      </main>
    );
  }

  if (!exam) {
    return (
      <main className="wait">
        <p className="hint">시험 정보를 불러오는 중...</p>
      </main>
    );
  }

  const minutes = Math.round((Date.parse(exam.endAt) - Date.parse(exam.startAt)) / 60000);

  return (
    <main className="wait">
      <StatusBadge status={exam.status} />
      <h1 className="wait-title">{exam.title}</h1>
      <ul className="wait-chips">
        <li>시작 {formatClock(exam.startAt, now)}</li>
        <li>종료 {formatClock(exam.endAt, now)}</li>
        <li>
          {exam.questionCount}문항 · 제한 시간 {minutes}분
        </li>
      </ul>

      <section className="card countdown" aria-live="polite">
        <p className="countdown-label">{shouldStart ? "시험을 여는 중이에요" : "시험 시작까지"}</p>
        <p className="countdown-time" role="timer">
          {formatRemaining(Math.ceil(Math.max(0, remainingMs) / 1000))}
        </p>
        <p className="hint">서버 시각 기준 · 30초마다 시험 정보 동기화</p>
      </section>

      <section className="wait-guide">
        <h2>안내</h2>
        <ul>
          <li>답안은 입력 2~3초 뒤 자동으로 저장돼요.</li>
          <li>새로고침하거나 다시 접속해도 답안이 유지돼요.</li>
          <li>시작 시각이 되면 시험 화면으로 자동 이동해요.</li>
        </ul>
      </section>
    </main>
  );
}
