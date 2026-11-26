import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { closeExam, getExam, getExamStatus } from "../../api/adminExam";
import { serverNow } from "../../api/client";
import ErrorMessage from "../../components/ErrorMessage";
import Modal from "../../components/Modal";
import StatusBadge from "../../components/StatusBadge";
import { formatMonthDayTime, formatRemaining, formatTime } from "../../utils/format";

const POLL_MS = 5000; // 현황 자동 갱신 간격
const TICK_MS = 250; // 남은 시간 갱신 간격 (1초보다 짧게 해서 초가 건너뛰지 않게)
const COPIED_MS = 2000; // "복사됨" 표시 시간

const NONE = "—";

// 학생 상태 → 배지 글자
const STUDENT_STATUS = {
  WAITING: "대기 중",
  IN_PROGRESS: "응시 중",
  SUBMITTED: "제출 완료",
};

// 표 위 필터 (저장 실패는 상태가 아니라 실패 횟수로 거른다)
const FILTERS = [
  { key: "ALL", label: "전체", match: () => true },
  { key: "WAITING", label: "대기 중", match: (s) => s.status === "WAITING" },
  { key: "IN_PROGRESS", label: "응시 중", match: (s) => s.status === "IN_PROGRESS" },
  { key: "SUBMITTED", label: "제출 완료", match: (s) => s.status === "SUBMITTED" },
  { key: "SAVE_FAILED", label: "저장 실패", match: (s) => s.saveFailCount > 0 },
];

const matcherOf = (key) => FILTERS.find((f) => f.key === key).match;

// 시작 전이면 시작까지, 진행 중이면 종료까지 남은 시간 (서버 시각 기준, 이 부분만 따로 다시 그린다)
function TimeLeft({ exam }) {
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const tick = setInterval(() => setNow(serverNow()), TICK_MS);
    return () => clearInterval(tick);
  }, []);

  if (exam.status === "CLOSED") return <>종료됨 ({formatMonthDayTime(exam.endAt)})</>;

  const [label, target] = exam.status === "PUBLISHED" ? ["시작까지", exam.startAt] : ["종료까지", exam.endAt];
  const seconds = Math.ceil(Math.max(0, Date.parse(target) - now) / 1000);
  return (
    <>
      {label} <span role="timer">{formatRemaining(seconds)}</span>
    </>
  );
}

// 시험 코드 크게 + 복사 버튼
function ExamCode({ code }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    navigator.clipboard?.writeText(code).then(
      () => setCopied(true),
      () => {}, // 복사 권한이 없으면 그대로 둔다 (코드는 화면에 크게 보인다)
    );
  };

  return (
    <div className="status-code">
      <p className="status-code-label">시험 코드</p>
      <div className="status-code-row">
        <strong className="status-code-value">{code}</strong>
        <button type="button" className="status-code-copy" onClick={copy}>
          {copied ? "복사됨" : "복사"}
        </button>
      </div>
    </div>
  );
}

function StatCard({ label, value, danger = false }) {
  return (
    <div className="stat-card">
      <p className="stat-card-label">{label}</p>
      <p className={danger && value > 0 ? "stat-card-value stat-card-danger" : "stat-card-value"}>{value}</p>
    </div>
  );
}

// 관리자 시험 현황: 시험 코드, 남은 시간, 요약 카드, 학생 표 (5초마다 갱신), 조기 종료
export default function AdminExamStatusPage() {
  const { examId } = useParams();
  const [exam, setExam] = useState(null); // 현황 응답 (불러오기 전에는 null)
  const [loadError, setLoadError] = useState(""); // 처음 불러오기 실패
  const [pollError, setPollError] = useState(false); // 갱신 실패 (이전 현황은 계속 보여준다)
  const [questionCount, setQuestionCount] = useState(null); // "답한 문항 4 / 10"의 10
  const [filter, setFilter] = useState("ALL");
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState("");
  const loadedRef = useRef(false); // 한 번이라도 현황을 받았는지

  const load = useCallback(
    () =>
      getExamStatus(examId).then(
        (data) => {
          loadedRef.current = true;
          setExam(data);
          setLoadError("");
          setPollError(false);
        },
        (err) => {
          // 이미 화면이 있으면 그대로 두고 다음 갱신을 기다린다
          if (loadedRef.current) setPollError(true);
          else setLoadError(err.message);
        },
      ),
    [examId],
  );

  useEffect(() => {
    load();
    const poll = setInterval(load, POLL_MS);
    return () => clearInterval(poll);
  }, [load]);

  // 문항 수는 공개 뒤 바뀌지 않아서 한 번만 받는다 (실패하면 답한 수만 보여준다)
  useEffect(() => {
    let cancelled = false;
    getExam(examId).then(
      (detail) => {
        if (!cancelled) setQuestionCount(detail.questions?.length ?? null);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [examId]);

  const closeConfirm = useCallback(() => {
    setConfirming(false);
    setCloseError("");
  }, []);

  const closeNow = async () => {
    setClosing(true);
    setCloseError("");
    try {
      await closeExam(examId);
      await load(); // 종료 상태를 바로 보여준다
      setConfirming(false);
    } catch (err) {
      setCloseError(err.message);
    } finally {
      setClosing(false);
    }
  };

  if (!exam) {
    return (
      <main className="page">
        {loadError ? (
          <>
            <ErrorMessage>{loadError}</ErrorMessage>
            <p className="page-note">
              <Link to="/admin/exams">시험 목록으로</Link>
            </p>
          </>
        ) : (
          <p className="hint">불러오는 중...</p>
        )}
      </main>
    );
  }

  // 공개 전 시험은 현황이 없으니 편집 화면으로
  if (exam.status === "DRAFT") return <Navigate to={`/admin/exams/${examId}/edit`} replace />;

  const { summary, students } = exam;
  const canClose = exam.status === "PUBLISHED" || exam.status === "OPEN";
  const shown = students.filter(matcherOf(filter));

  return (
    <main className="page status-page">
      <div className="page-head status-head">
        <div className="page-title">
          <div className="status-title-row">
            <h1>{exam.title}</h1>
            <StatusBadge status={exam.status} />
          </div>
          <p>
            <TimeLeft exam={exam} /> · 5초마다 자동 갱신
          </p>
        </div>
        {canClose && (
          <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>
            조기 종료
          </button>
        )}
      </div>

      {pollError && (
        <p className="notice status-notice" role="status">
          최신 현황을 불러오지 못했어요. 5초 뒤 다시 시도해요.
        </p>
      )}

      <div className="status-overview">
        <ExamCode code={exam.code} />
        <div className="stat-cards">
          <StatCard label="대기 중" value={summary.waiting} />
          <StatCard label="응시 중" value={summary.inProgress} />
          <StatCard label="제출 완료" value={summary.submitted} />
          <StatCard label="저장 실패 발생" value={summary.saveFailed} danger />
        </div>
      </div>

      <div className="status-filters" role="group" aria-label="학생 상태 필터">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="status-filter"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
          >
            {f.label} {students.filter(f.match).length}
          </button>
        ))}
      </div>

      {students.length === 0 ? (
        <p className="empty">아직 입장한 학생이 없어요. 학생에게 시험 코드를 알려 주세요.</p>
      ) : shown.length === 0 ? (
        <p className="empty">해당하는 학생이 없어요.</p>
      ) : (
        <div className="table-wrap">
          <table className="table student-table">
            <colgroup>
              <col className="col-name" />
              <col className="col-name" />
              <col className="col-name" />
              <col className="col-time" />
              <col className="col-time" />
              <col className="col-count" />
              <col className="col-count" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">이름</th>
                <th scope="col">아이디</th>
                <th scope="col">상태</th>
                <th scope="col">입장 시각</th>
                <th scope="col">마지막 저장</th>
                <th scope="col">답한 문항</th>
                <th scope="col">저장 실패</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.loginId}>
                  <td className="student-name">{s.name}</td>
                  <td>{s.loginId}</td>
                  <td>
                    <span className={`badge badge-student-${s.status.toLowerCase()}`}>
                      {STUDENT_STATUS[s.status] ?? s.status}
                    </span>
                  </td>
                  <td>{s.joinedAt ? formatTime(s.joinedAt) : NONE}</td>
                  <td>{s.lastSavedAt ? formatTime(s.lastSavedAt) : NONE}</td>
                  <td>{questionCount === null ? s.answeredCount : `${s.answeredCount} / ${questionCount}`}</td>
                  <td className={s.saveFailCount > 0 ? "student-fail" : undefined}>{s.saveFailCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirming && (
        <Modal
          title="시험을 지금 종료할까요?"
          onClose={closing ? undefined : closeConfirm}
          actions={
            <>
              <button type="button" className="btn btn-ghost" disabled={closing} onClick={closeConfirm} autoFocus>
                취소
              </button>
              <button type="button" className="btn btn-danger" disabled={closing} onClick={closeNow}>
                {closing ? "종료하는 중..." : "종료하기"}
              </button>
            </>
          }
        >
          {exam.status === "PUBLISHED" && <p>아직 시작 전이라 종료하면 학생이 이 시험을 볼 수 없어요.</p>}
          {summary.inProgress > 0 && (
            <p>
              응시 중인 학생 <strong className="modal-warn">{summary.inProgress}명</strong>의 답안은 마지막으로 저장된
              상태로 제출돼요.
            </p>
          )}
          <p>종료한 뒤에는 다시 열 수 없어요.</p>
          <ErrorMessage>{closeError}</ErrorMessage>
        </Modal>
      )}
    </main>
  );
}
