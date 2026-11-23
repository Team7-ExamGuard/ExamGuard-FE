import symbol from "../assets/icons/examguard-symbol.svg";

// ExamGuard 로고 (방패 심볼 + 글자). 헤더·로그인 카드에서 같이 쓴다
export default function Logo() {
  return (
    <span className="logo">
      <img src={symbol} width="32" height="32" alt="" />
      <span>
        Exam<span className="logo-accent">Guard</span>
      </span>
    </span>
  );
}
