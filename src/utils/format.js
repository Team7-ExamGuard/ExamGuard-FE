const pad = (n) => String(n).padStart(2, "0");

// Date | ISO 문자열 → "HH:mm:ss"
export function formatTime(value) {
  const d = new Date(value);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// Date | ISO 문자열 → "YYYY-MM-DD HH:mm"
export function formatDateTime(value) {
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Date | ISO 문자열 → "2026.11.20 14:40:02" (제출 시각처럼 초까지 보여줄 때)
export function formatFullDateTime(value) {
  const d = new Date(value);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${formatTime(d)}`;
}

// Date | ISO 문자열 → "11.20 14:00" (관리자 표처럼 연도 없이 짧게 보여줄 때)
export function formatMonthDayTime(value) {
  const d = new Date(value);
  return `${d.getMonth() + 1}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ISO 문자열 → <input type="datetime-local">의 값 "2026-12-10T10:00" (이 컴퓨터 시간대, 없으면 "")
export function toDateTimeLocal(value) {
  if (!value) return "";
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// <input type="datetime-local">의 값 → ISO 문자열 (비어 있으면 null)
export function fromDateTimeLocal(value) {
  return value ? new Date(value).toISOString() : null;
}

// Date | ISO 문자열 → "14:00", 오늘이 아니면 "11.20 14:00"
export function formatClock(value, now = Date.now()) {
  const d = new Date(value);
  const today = new Date(now);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toDateString() === today.toDateString() ? hm : `${d.getMonth() + 1}.${pad(d.getDate())} ${hm}`;
}

// 남은 초 → "1:05:09" 또는 "05:09"
export function formatRemaining(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}
