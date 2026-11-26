import { useEffect, useState } from "react";

// 브라우저가 인터넷에 연결돼 있는지 (연결이 끊기거나 다시 연결되면 화면이 다시 그려진다)
// navigator.onLine이 false면 확실히 끊긴 것. true여도 실제 서버에 닿는다는 보장은 없다
export default function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return online;
}
