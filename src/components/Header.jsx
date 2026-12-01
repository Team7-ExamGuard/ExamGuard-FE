import { Link, useMatch } from "react-router-dom";
import Logo from "./Logo";

export default function Header({ user, onLogout }) {
  // 시험 응시 화면은 자기 상단 바(로고·제목·저장 상태·남은 시간)를 쓴다 (피그마 "Exam Top Bar")
  const taking = useMatch("/exam/:examId/take");
  if (taking) return null;

  return (
    <header className="header">
      <Link to="/" aria-label="ExamGuard 홈">
        <Logo />
      </Link>
      <div className="header-user">
        <span className="header-name">{user.name} 님</span>
        <button type="button" className="header-logout" onClick={onLogout}>
          로그아웃
        </button>
      </div>
    </header>
  );
}
