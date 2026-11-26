import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { serverNow } from "../../api/client";
import { getAnswers, getExam, getQuestions } from "../../api/studentExam";
import ErrorMessage from "../../components/ErrorMessage";
import useExamAnswers from "../../hooks/useExamAnswers";
import useOnline from "../../hooks/useOnline";
import { formatRemaining, formatTime } from "../../utils/format";

const TICK_MS = 250; // 남은 시간 갱신 간격 (대기 화면과 같은 이유로 1초보다 짧게)

const TYPE_LABEL = {
  MULTIPLE_CHOICE: "객관식",
  SHORT_ANSWER: "단답형",
};

// 답을 했는지 (mock의 answeredCount와 같은 기준: 빈 문자열은 미답)
const isAnswered = (value) => value !== undefined && value !== null && value !== "";

// 남은 시간 (서버 시각 기준). 이 부분만 0.25초마다 다시 그려지도록 따로 뺐다
function RemainingTime({ endAt }) {
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const tick = setInterval(() => setNow(serverNow()), TICK_MS);
    return () => clearInterval(tick);
  }, []);

  const seconds = Math.ceil(Math.max(0, Date.parse(endAt) - now) / 1000);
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

// TODO(4단계): 제출 모달, 시간 종료 시 입력 잠금·자동 제출 (EXAM_CLOSED·ALREADY_SUBMITTED로 저장이 실패한 경우 포함)
export default function ExamTakePage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const [exam, setExam] = useState(null);
  const [questions, setQuestions] = useState(null);
  const [current, setCurrent] = useState(0); // 보고 있는 문항 위치 (0부터)
  const [error, setError] = useState("");
  // answers: { [문항 id]: 객관식은 보기 번호(0부터), 단답형은 문자열 }
  const { answers, setAnswer, restore, saveState, saveNow, isSaveFailed } = useExamAnswers(examId);
  const online = useOnline();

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
  const answeredCount = questions.filter((q) => isAnswered(answers[q.id])).length;
  const isFirst = current === 0;
  const isLast = current === questions.length - 1;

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
          <RemainingTime endAt={exam.endAt} />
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
        {/* TODO(5단계): 확인 모달(미답 수, 제출 후 수정 불가) + 제출 API */}
        <button type="button" className="btn btn-primary" onClick={() => navigate(`/exam/${examId}/done`)}>
          (임시) 최종 제출
        </button>
      </div>
    </main>
  );
}
