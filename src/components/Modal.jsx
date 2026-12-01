import { useEffect } from "react";

// 화면 가운데 뜨는 확인 창. 뒤쪽은 어둡게 덮어서 클릭할 수 없게 한다
//   title   창 제목
//   actions 아래쪽 버튼들 (없으면 버튼 줄을 그리지 않는다)
//   onClose Esc 키로 닫을 때 부를 함수 (없으면 Esc로 닫히지 않는다)
//   wide    입력칸이 많은 창은 넓게 (기본 440 → 600)
//   className 화면별로 모양을 바꿀 때 덧붙일 클래스 (예: 응시 화면 제출 확인 창 modal-submit)
export default function Modal({ title, children, actions, onClose, wide = false, className = "" }) {
  useEffect(() => {
    if (!onClose) return;
    const closeOnEsc = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEsc);
    return () => window.removeEventListener("keydown", closeOnEsc);
  }, [onClose]);

  return (
    <div className="modal-backdrop">
      <div
        className={["card modal", wide && "modal-wide", className].filter(Boolean).join(" ")}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <h2 id="modal-title" className="modal-title">
          {title}
        </h2>
        <div className="modal-body">{children}</div>
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}
