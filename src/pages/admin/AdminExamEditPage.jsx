import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { createExam, getExam, publishExam, updateExam } from "../../api/adminExam";
import { serverNow } from "../../api/client";
import ErrorMessage from "../../components/ErrorMessage";
import Modal from "../../components/Modal";
import StatusBadge from "../../components/StatusBadge";
import { formatDateTime, formatTime, fromDateTimeLocal, toDateTimeLocal } from "../../utils/format";
import { QUESTION_TYPE_LABEL, newQuestion } from "./question";
import QuestionEditModal from "./QuestionEditModal";

const EMPTY_FORM = { title: "", startAt: "", endAt: "", questions: [] };

// 문항 목록을 그릴 때 쓰는 화면용 키 (서버로는 보내지 않는다)
let lastKey = 0;
const withKey = (question) => ({ ...question, key: ++lastKey });

// 서버 시험 → 화면 입력값 (시각은 datetime-local 형식)
const toForm = (exam) => ({
  title: exam.title ?? "",
  startAt: toDateTimeLocal(exam.startAt),
  endAt: toDateTimeLocal(exam.endAt),
  questions: exam.questions.map(({ id, type, content, options, answer }) =>
    withKey({ id, type, content, options, answer }),
  ),
});

// 화면 입력값 → 저장 요청 본문 (문항 배열 순서가 문항 순서)
const toBody = (form) => ({
  title: form.title,
  startAt: fromDateTimeLocal(form.startAt),
  endAt: fromDateTimeLocal(form.endAt),
  questions: form.questions.map((q) => ({
    id: q.id,
    type: q.type,
    content: q.content,
    options: q.options,
    answer: q.answer,
  })),
});

// 공개 전에 화면에서 먼저 확인 (백엔드 공개 검증과 같은 규칙·문구)
function publishProblem(form, now) {
  if (!form.title.trim()) return "제목을 입력하세요.";
  if (!form.startAt || !form.endAt) return "시작·종료 시각을 입력하세요.";
  const start = Date.parse(fromDateTimeLocal(form.startAt));
  const end = Date.parse(fromDateTimeLocal(form.endAt));
  if (start <= now) return "시작 시각은 현재 이후여야 합니다.";
  if (end <= start) return "종료 시각은 시작 시각 이후여야 합니다.";
  if (form.questions.length === 0) return "문항을 1개 이상 추가하세요.";
  for (const [i, q] of form.questions.entries()) {
    const no = i + 1;
    if (!q.content?.trim()) return `${no}번 문항 내용을 입력하세요.`;
    if (q.type === "MULTIPLE_CHOICE") {
      if (q.options?.length !== 4 || q.options.some((o) => !o?.trim())) return `${no}번 문항의 보기 4개를 모두 입력하세요.`;
      if (![0, 1, 2, 3].includes(q.answer)) return `${no}번 문항의 정답을 선택하세요.`;
    } else if (!String(q.answer ?? "").trim()) {
      return `${no}번 문항의 정답을 입력하세요.`;
    }
  }
  return "";
}

// 관리자 시험 만들기·편집 (작성 중인 시험만): 기본 정보, 문항 목록, 임시 저장, 공개하기
// 주소(방문 기록)가 바뀌면 입력값이 섞이지 않게 편집기를 새로 그린다.
// 새 시험을 처음 저장해 주소만 편집 주소로 바꿀 때는 editorKey를 넘겨서 입력 중인 화면을 그대로 둔다
export default function AdminExamEditPage() {
  const { examId } = useParams(); // 새 시험이면 없음
  const location = useLocation();
  const editorKey = location.state?.editorKey ?? location.key;
  return <ExamEditor key={editorKey} editorKey={editorKey} initialExamId={examId} />;
}

function ExamEditor({ editorKey, initialExamId }) {
  const navigate = useNavigate();
  const [examId, setExamId] = useState(initialExamId); // 새 시험은 처음 저장한 뒤에 생긴다
  const [form, setForm] = useState(initialExamId ? null : EMPTY_FORM); // 불러오기 전에는 null
  const [loadError, setLoadError] = useState("");
  const [publishedId, setPublishedId] = useState(null); // 이미 공개된 시험이면 현황 화면으로
  const [dirty, setDirty] = useState(false); // 저장하지 않은 변경이 있는지
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // 문항 창: { index(새 문항이면 null), question }
  const [confirmingPublish, setConfirmingPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");

  useEffect(() => {
    if (!initialExamId) return;
    let cancelled = false;
    getExam(initialExamId).then(
      (exam) => {
        if (cancelled) return;
        if (exam.status !== "DRAFT") setPublishedId(exam.id);
        else setForm(toForm(exam));
      },
      (err) => {
        if (!cancelled) setLoadError(err.message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [initialExamId]);

  // 저장하지 않고 창을 닫거나 새로고침하면 브라우저가 한 번 묻게 한다
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (changes) => {
    setForm((prev) => ({ ...prev, ...changes }));
    setDirty(true);
  };

  const saveQuestion = (question) => {
    const { index } = editing;
    update({
      questions:
        index === null
          ? [...form.questions, withKey(question)]
          : form.questions.map((q, i) => (i === index ? { ...q, ...question } : q)),
    });
    setEditing(null);
  };

  const removeQuestion = (index) => update({ questions: form.questions.filter((_, i) => i !== index) });

  // 지금 입력값을 서버에 저장하고 시험 id를 돌려준다 (새 시험이면 만들고 주소를 편집 주소로 바꾼다)
  const persist = async () => {
    const body = toBody(form);
    if (examId) {
      await updateExam(examId, body);
      return examId;
    }
    const { id } = await createExam(body);
    setExamId(String(id));
    navigate(`/admin/exams/${id}/edit`, { replace: true, state: { editorKey } });
    return String(id);
  };

  const saveDraft = async () => {
    setSaving(true);
    setError("");
    try {
      await persist();
      setDirty(false);
      setSavedAt(Date.now());
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openPublish = () => {
    const problem = publishProblem(form, serverNow());
    setError(problem);
    if (problem) return;
    setPublishError("");
    setConfirmingPublish(true);
  };

  // 공개는 서버에 저장된 내용으로 하므로 먼저 저장하고 공개한다
  const publishNow = async () => {
    setPublishing(true);
    setPublishError("");
    try {
      const id = await persist();
      setDirty(false);
      await publishExam(id);
      navigate(`/admin/exams/${id}`, { replace: true });
    } catch (err) {
      setPublishError(err.message);
      setPublishing(false);
    }
  };

  if (publishedId) return <Navigate to={`/admin/exams/${publishedId}`} replace />;

  if (!form) {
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

  const busy = saving || publishing;
  const count = form.questions.length;

  return (
    <main className="page edit-page">
      <div className="page-head">
        <div className="edit-title-row">
          <h1>{examId ? "시험 편집" : "새 시험 만들기"}</h1>
          <StatusBadge status="DRAFT" />
        </div>
        <div className="edit-actions">
          {savedAt && !dirty && (
            <p className="edit-saved" role="status">
              임시 저장했어요 ({formatTime(savedAt)})
            </p>
          )}
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={saveDraft}>
            {saving ? "저장 중..." : "임시 저장"}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={openPublish}>
            공개하기
          </button>
        </div>
      </div>

      <ErrorMessage>{error}</ErrorMessage>

      <section className="edit-section" aria-labelledby="edit-basic">
        <h2 id="edit-basic">기본 정보</h2>
        <label className="field">
          제목
          <input
            value={form.title}
            onChange={(e) => update({ title: e.target.value })}
            placeholder="예: 중1 과학 단원평가"
            maxLength={200}
          />
        </label>
        <div className="edit-times">
          <label className="field">
            시작 시각
            <input type="datetime-local" value={form.startAt} onChange={(e) => update({ startAt: e.target.value })} />
          </label>
          <label className="field">
            종료 시각
            <input type="datetime-local" value={form.endAt} onChange={(e) => update({ endAt: e.target.value })} />
          </label>
        </div>
      </section>

      <section className="edit-section edit-questions" aria-labelledby="edit-questions">
        <div className="edit-section-head">
          <h2 id="edit-questions">문항 {count}개</h2>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setEditing({ index: null, question: newQuestion() })}
          >
            <span aria-hidden="true">+&nbsp;</span>문항 추가
          </button>
        </div>
        {count === 0 ? (
          <p className="empty">아직 문항이 없어요. "문항 추가"로 첫 문항을 만들어 보세요.</p>
        ) : (
          <ol className="question-list">
            {form.questions.map((q, i) => (
              <li key={q.key} className="question-item">
                <span className="question-no">{i + 1}</span>
                <span className="question-type">{QUESTION_TYPE_LABEL[q.type]}</span>
                <span className="question-content">{q.content || "(내용 없음)"}</span>
                <button
                  type="button"
                  className="text-btn"
                  aria-label={`${i + 1}번 문항 수정`}
                  onClick={() => setEditing({ index: i, question: q })}
                >
                  수정
                </button>
                <button
                  type="button"
                  className="text-btn text-btn-danger"
                  aria-label={`${i + 1}번 문항 삭제`}
                  onClick={() => removeQuestion(i)}
                >
                  삭제
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="edit-note">공개하면 시험 코드가 발급되고, 이후에는 시험을 수정할 수 없어요.</p>

      {editing && (
        <QuestionEditModal
          number={editing.index === null ? null : editing.index + 1}
          question={editing.question}
          onSave={saveQuestion}
          onCancel={() => setEditing(null)}
        />
      )}

      {confirmingPublish && (
        <Modal
          title="시험을 공개할까요?"
          onClose={publishing ? undefined : () => setConfirmingPublish(false)}
          actions={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={publishing}
                onClick={() => setConfirmingPublish(false)}
                autoFocus
              >
                취소
              </button>
              <button type="button" className="btn btn-primary" disabled={publishing} onClick={publishNow}>
                {publishing ? "공개하는 중..." : "공개하기"}
              </button>
            </>
          }
        >
          <dl className="publish-summary">
            <div>
              <dt>제목</dt>
              <dd>{form.title}</dd>
            </div>
            <div>
              <dt>시간</dt>
              <dd>
                {formatDateTime(fromDateTimeLocal(form.startAt))} ~ {formatDateTime(fromDateTimeLocal(form.endAt))}
              </dd>
            </div>
            <div>
              <dt>문항</dt>
              <dd>{count}개</dd>
            </div>
          </dl>
          <p>
            공개하면 시험 코드가 발급되고, <strong className="modal-warn">이후에는 수정할 수 없어요.</strong>
          </p>
          <ErrorMessage>{publishError}</ErrorMessage>
        </Modal>
      )}
    </main>
  );
}
