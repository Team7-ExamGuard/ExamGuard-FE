// 시험 상태 배지 (DRAFT / PUBLISHED / OPEN / CLOSED)
// 색은 App.css의 .badge-<상태>에서 정한다
export default function StatusBadge({ status }) {
  return <span className={`badge badge-${status.toLowerCase()}`}>{status}</span>;
}
