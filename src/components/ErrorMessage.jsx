import alertIcon from "../assets/icons/alert.svg";

// 빨간 오류 상자 (경고 아이콘 + 문구). 문구가 없으면 아무것도 그리지 않는다
export default function ErrorMessage({ children }) {
  if (!children) return null;
  return (
    <p className="error" role="alert">
      <img src={alertIcon} width="18" height="18" alt="" />
      <span>{children}</span>
    </p>
  );
}
