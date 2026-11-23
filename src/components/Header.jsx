import { Link } from "react-router-dom";
import Logo from "./Logo";

export default function Header({ user, onLogout }) {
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
