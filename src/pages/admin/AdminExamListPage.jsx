import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getExams } from "../../api/adminExam";
import ErrorMessage from "../../components/ErrorMessage";
import StatusBadge from "../../components/StatusBadge";
import { formatDateTime } from "../../utils/format";

// 행을 누르면 갈 곳: 아직 공개 전(DRAFT)이면 편집, 공개된 뒤에는 현황
const examLink = (exam) => (exam.status === "DRAFT" ? `/admin/exams/${exam.id}/edit` : `/admin/exams/${exam.id}`);

// 시각이 아직 정해지지 않은 시험(작성 중)도 있어서 없으면 "-"
const dateOrDash = (value) => (value ? formatDateTime(value) : "-");

// 관리자 시험 목록: 시험 표 + 새 시험 만들기
export default function AdminExamListPage() {
  const navigate = useNavigate();
  const [exams, setExams] = useState(null); // 불러오기 전에는 null
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    getExams().then(
      (list) => {
        if (!cancelled) setExams(list);
      },
      (err) => {
        if (!cancelled) setError(err.message);
      },
    );

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="page">
      <div className="page-head">
        <h1>시험 목록</h1>
        <Link to="/admin/exams/new" className="btn btn-primary">
          새 시험 만들기
        </Link>
      </div>

      {error ? (
        <ErrorMessage>{error}</ErrorMessage>
      ) : !exams ? (
        <p className="hint">불러오는 중...</p>
      ) : exams.length === 0 ? (
        <p className="empty">아직 만든 시험이 없어요. "새 시험 만들기"로 첫 시험을 만들어 보세요.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">제목</th>
                <th scope="col">상태</th>
                <th scope="col">시험 코드</th>
                <th scope="col">시작</th>
                <th scope="col">종료</th>
                <th scope="col" className="num">
                  입장 인원
                </th>
              </tr>
            </thead>
            <tbody>
              {exams.map((exam) => (
                // 행 어디를 눌러도 이동. 키보드로는 제목 링크(Tab → Enter)로 이동한다
                <tr key={exam.id} className="table-row-link" onClick={() => navigate(examLink(exam))}>
                  <td className="exam-list-title">
                    {/* 링크를 누르면 행 클릭까지 같이 일어나 두 번 이동하지 않도록 막는다 */}
                    <Link to={examLink(exam)} onClick={(e) => e.stopPropagation()}>
                      {exam.title || "(제목 없음)"}
                    </Link>
                  </td>
                  <td>
                    <StatusBadge status={exam.status} />
                  </td>
                  <td>{exam.code ? <span className="exam-code">{exam.code}</span> : "-"}</td>
                  <td>{dateOrDash(exam.startAt)}</td>
                  <td>{dateOrDash(exam.endAt)}</td>
                  <td className="num">{exam.joinedCount}명</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
