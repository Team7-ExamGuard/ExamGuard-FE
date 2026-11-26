import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { serverNow } from "../../api/client";
import { getAnswers, getExam, getQuestions } from "../../api/studentExam";
import ErrorMessage from "../../components/ErrorMessage";
import Modal from "../../components/Modal";
import useExamAnswers, { retryDelay } from "../../hooks/useExamAnswers";
import useOnline from "../../hooks/useOnline";
import { formatRemaining, formatTime } from "../../utils/format";

const TICK_MS = 250; // 남은 시간 갱신 간격 (대기 화면과 같은 이유로 1초보다 짧게)

const TYPE_LABEL = {
  MULTIPLE_CHOICE: "객관식",
  SHORT_ANSWER: "단답형",
};

// 답을 했는지 (mock의 answeredCount와 같은 기준: 빈 문자열은 미답)
const isAnswered = (value) => value !== undefined && value !== null && value !== "";
const countAnswered = (questions, answers) => questions.filter((q) => isAnswered(answers[q.id])).length;

// 남은 시간 (서버 시각 기준). 이 부분만 0.25초마다 다시 그려지도록 따로 뺐다
// 0초가 되면 onTimeUp으로 알린다
function RemainingTime({ endAt, onTimeUp }) {
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const tick = setInterval(() => setNow(serverNow()), TICK_MS);
    return () => clearInterval(tick);
  }, []);

  const seconds = Math.ceil(Math.max(0, Date.parse(endAt) - now) / 1000);
  const timeUp = seconds === 0;

  useEffect(() => {
    if (timeUp) onTimeUp();
  }, [timeUp, onTimeUp]);

  return (
    <p className="take-timer">
      <span>남은 시간</span>
      <strong role="timer">{formatRemaining(seconds)}</strong>
    </p>
  );
}

// 저장 상태 (useExamAnswers의 saveState)
function SaveStatus({ status, savedAt }) {
  const text = {
    idle: "답을 고르면 자동으로 저장돼요",
    pending: "저장 대기 중",
    saving: "저장 중...",
    saved: savedAt ? `저장 완료 (${formatTime(savedAt)})` : "저장 완료",
    retrying: "저장 실패, 재시도 중",
    failed: "저장 실패",
  }[status];
  return (
    <p className={`take-save is-${status}`} role="status">
      {text}
    </p>
  );
}

// 네비게이터 버튼 상태 글자 (저장 실패 > 답함 > 미답 순으로 우선)
const navState = (saveFailed, answered) => (saveFailed ? "저장 실패" : answered ? "답함" : "미답");

// 더 제출할 필요가 없는 실패: 이미 제출했거나(다른 탭 등), 제출 가능 시간이 지나 서버가 마감함
// → 완료 화면으로 가서 결과를 보여준다
const isFinished = (err) => err?.code === "ALREADY_SUBMITTED" || err?.code === "EXAM_CLOSED";

const submitErrorText = (err) =>
  err?.status === 0 ? "인터넷 연결이 끊겨 제출하지 못했어요." : err?.message || "제출하지 못했어요.";

export default function ExamTakePage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const [exam, setExam] = useState(null);
  const [questions, setQuestions] = useState(null);
  const [current, setCurrent] = useState(0); // 보고 있는 문항 위치 (0부터)
  const [error, setError] = useState("");
  // answers: { [문항 id]: 객관식은 보기 번호(0부터), 단답형은 문자열 }
  const { answers, setAnswer, restore, saveState, saveNow, isSaveFailed, submit } = useExamAnswers(examId);
  const online = useOnline();

  const [confirming, setConfirming] = useState(false); // 제출 확인 창이 열려 있는지
  const [submitting, setSubmitting] = useState(false); // 확인 창에서 제출 요청 중인지
  const [submitError, setSubmitError] = useState("");
  const [timeUp, setTimeUp] = useState(false); // 시험 시간이 끝났는지 (입력 잠금 + 자동 제출)
  const locked = timeUp || submitting; // 답을 바꿀 수 없는 상태

  // 제출이 끝나면 완료 화면으로 (replace: 뒤로 가기로 응시 화면에 돌아오지 않게)
  const goDone = useCallback(
    (state) => navigate(`/exam/${examId}/done`, { replace: true, state }),
    [examId, navigate],
  );

  const handleTimeUp = useCallback(() => {
    setTimeUp(true);
    setSubmitError("");
  }, []);

  // 시험 정보·문항·저장된 답안 불러오기
  useEffect(() => {
    let cancelled = false;

    Promise.all([getExam(examId), getQuestions(examId), getAnswers(examId)]).then(
      ([examData, questionList, savedAnswers]) => {
        if (cancelled) return;
        if (examData.attempt?.status === "SUBMITTED") {
          navigate(`/exam/${examId}/done`, { replace: true });
          return;
        }
        restore(savedAnswers); // 서버 답안과 이 브라우저 답안 중 최신으로
        setExam(examData);
        setQuestions(questionList);
      },
      (err) => {
        if (cancelled) return;
        if (err.code === "ALREADY_SUBMITTED") return navigate(`/exam/${examId}/done`, { replace: true });
        // 아직 시작 전이면 대기 화면으로 (주소를 직접 입력한 경우 등)
        if (err.code === "EXAM_NOT_STARTED") return navigate(`/exam/${examId}/wait`, { replace: true });
        if (err.code === "EXAM_CLOSED") return setError("이미 종료된 시험입니다.");
        if (err.code === "EXAM_NOT_FOUND") return setError("입장하지 않은 시험입니다.");
        setError(err.message);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [examId, navigate, restore]);

  // 시간이 끝나면 자동 제출. 실패하면 간격을 늘려 가며 다시 시도한다
  // (서버는 종료 후 잠깐(유예 시간) 제출을 받고, 그 뒤엔 마지막 저장 답안으로 마감하고 EXAM_CLOSED를 돌려준다)
  useEffect(() => {
    if (!timeUp) return;
    let stopped = false;
    let timer = null;
    let failCount = 0;

    const trySubmit = () => {
      submit().then(
        ({ answers: sent }) => {
          if (!stopped) goDone({ autoSubmitted: true, answeredCount: countAnswered(questions, sent) });
        },
        (err) => {
          if (stopped) return;
          if (isFinished(err)) return goDone({ autoSubmitted: true });
          failCount += 1;
          setSubmitError(`${submitErrorText(err)} 다시 시도하는 중이에요...`);
          timer = setTimeout(trySubmit, retryDelay(failCount));
        },
      );
    };
    trySubmit();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [timeUp, submit, goDone, questions]);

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

  if (!exam || !questions) {
    return (
      <main className="wait">
        <p className="hint">문항을 불러오는 중...</p>
      </main>
    );
  }

  if (questions.length === 0) {
    return (
      <main className="wait">
        <p className="hint">이 시험에는 문항이 없습니다.</p>
      </main>
    );
  }

  const question = questions[current];
  const answeredCount = countAnswered(questions, answers);
  const isFirst = current === 0;
  const isLast = current === questions.length - 1;

  const openConfirm = () => {
    setSubmitError("");
    setConfirming(true);
  };
  const closeConfirm = () => setConfirming(false);

  // 확인 창의 "제출하기"
  const submitNow = async () => {
    setSubmitting(true);
    setSubmitError("");
    try {
      const { answers: sent } = await submit();
      goDone({ answeredCount: countAnswered(questions, sent) });
    } catch (err) {
      if (isFinished(err)) return goDone();
      setSubmitting(false);
      setSubmitError(`${submitErrorText(err)} 잠시 뒤 다시 시도해 주세요.`);
      saveNow(); // 제출하지 못한 답안은 다시 자동 저장으로
    }
  };

  // 지금 문항의 답 바꾸기
  // 객관식은 클릭 한 번이면 답이 끝나니 바로 저장하고, 단답형은 입력이 멈출 때까지 기다렸다 저장한다
  // (단답형도 입력칸을 벗어나면(blur) 기다리지 않고 바로 저장)
  const answerCurrent = (value, options) => setAnswer(question.id, value, options);

  return (
    <main className="take">
      <div className="take-bar">
        <h1 className="take-title">{exam.title}</h1>
        <div className="take-bar-side">
          <SaveStatus status={saveState.status} savedAt={saveState.savedAt} />
          <RemainingTime endAt={exam.endAt} onTimeUp={handleTimeUp} />
        </div>
      </div>

      {!online && (
        <p className="take-offline" role="alert">
          인터넷 연결이 끊겼어요. 답안은 이 브라우저에 보관하고 있고, 다시 연결되면 자동으로 저장돼요.
        </p>
      )}

      <div className="take-body">
        <nav className="take-nav" aria-label="문항 목록">
          <p className="take-progress">
            <strong>{answeredCount}</strong> / {questions.length} 답함
          </p>
          <ol className="take-nav-list">
            {questions.map((q, i) => {
              const answered = isAnswered(answers[q.id]);
              const saveFailed = isSaveFailed(q.id);
              return (
                <li key={q.id}>
                  <button
                    type="button"
                    className={`take-nav-btn${answered ? " is-answered" : ""}${saveFailed ? " is-failed" : ""}`}
                    aria-current={i === current ? "step" : undefined}
                    aria-label={`${i + 1}번 (${navState(saveFailed, answered)})`}
                    onClick={() => setCurrent(i)}
                  >
                    {i + 1}
                  </button>
                </li>
              );
            })}
          </ol>
          <ul className="take-legend">
            <li className="is-answered">답함</li>
            <li>미답</li>
            <li className="is-failed">저장 실패</li>
          </ul>
        </nav>

        <section className="card take-question" aria-labelledby="question-content">
          <p className="take-question-meta">
            {current + 1}번 · {TYPE_LABEL[question.type] ?? question.type}
          </p>
          <h2 id="question-content" className="take-question-content">
            {question.content}
          </h2>

          {question.type === "MULTIPLE_CHOICE" ? (
            <div className="take-options" role="radiogroup" aria-labelledby="question-content">
              {question.options.map((option, i) => (
                <label key={i} className={`take-option${answers[question.id] === i ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name={`question-${question.id}`}
                    checked={answers[question.id] === i}
                    disabled={locked}
                    onChange={() => answerCurrent(i, { immediate: true })}
                  />
                  <span className="take-option-no">{i + 1}</span>
                  <span>{option}</span>
                </label>
              ))}
            </div>
          ) : (
            <input
              className="take-short"
              aria-label="답 입력"
              placeholder="답을 입력하세요"
              autoComplete="off"
              value={answers[question.id] ?? ""}
              disabled={locked}
              onChange={(e) => answerCurrent(e.target.value)}
              onBlur={() => saveNow()}
            />
          )}

          <div className="take-move">
            <button type="button" className="btn btn-ghost" disabled={isFirst} onClick={() => setCurrent(current - 1)}>
              이전
            </button>
            <button type="button" className="btn btn-ghost" disabled={isLast} onClick={() => setCurrent(current + 1)}>
              다음
            </button>
          </div>
        </section>
      </div>

      <div className="take-footer">
        <button type="button" className="btn btn-primary" disabled={locked} onClick={openConfirm}>
          최종 제출
        </button>
      </div>

      {confirming && !timeUp && (
        <Modal
          title="답안을 제출할까요?"
          onClose={submitting ? undefined : closeConfirm}
          actions={
            <>
              <button type="button" className="btn btn-ghost" disabled={submitting} onClick={closeConfirm} autoFocus>
                취소
              </button>
              <button type="button" className="btn btn-primary" disabled={submitting} onClick={submitNow}>
                {submitting ? "제출 중..." : "제출하기"}
              </button>
            </>
          }
        >
          {questions.length > answeredCount ? (
            <p>
              답하지 않은 문항이 <strong className="modal-warn">{questions.length - answeredCount}개</strong> 있어요.
            </p>
          ) : (
            <p>모든 문항에 답했어요.</p>
          )}
          <p>제출한 뒤에는 답안을 고칠 수 없어요.</p>
          <ErrorMessage>{submitError}</ErrorMessage>
        </Modal>
      )}

      {timeUp && (
        <Modal title="시험 시간이 끝났어요">
          <p>더 이상 답안을 고칠 수 없어요. 지금까지 작성한 답안을 제출하고 있어요.</p>
          <ErrorMessage>{submitError}</ErrorMessage>
        </Modal>
      )}
    </main>
  );
}
