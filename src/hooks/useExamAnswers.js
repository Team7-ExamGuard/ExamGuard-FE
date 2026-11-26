import { useCallback, useEffect, useRef, useState } from "react";
import { saveAnswers } from "../api/studentExam";
import { getJSON, setJSON, STORAGE_KEYS } from "../utils/storage";

export const SAVE_DELAY_MS = 2000; // 마지막 입력 후 이만큼 지나면 서버에 저장 (명세: 2~3초)

const currentLoginId = () => getJSON(STORAGE_KEYS.USER)?.loginId ?? null;

// 이 브라우저에 남아 있는 내 답안 { loginId, version, answers }
// 같은 브라우저에서 다른 학생이 응시한 기록은 무시한다
function loadLocalAnswers(examId) {
  const saved = getJSON(STORAGE_KEYS.answers(examId));
  return saved?.loginId === currentLoginId() ? saved : null;
}

// 시험 답안 관리: 입력할 때마다 localStorage에 바로 보관하고, 입력이 멈추면 서버에 저장한다.
//
// version: 답을 바꿀 때마다 1씩 올라가는 번호. 서버는 지금보다 큰 version만 받아서
// 오래된 답안이 새 답안을 덮어쓰지 못하게 한다.
//
// saveState.status
//   idle    아직 바꾼 답이 없음
//   pending 바꾼 답이 있고 저장을 기다리는 중 (입력이 멈추길 기다림)
//   saving  서버에 저장 중
//   saved   서버에 저장됨 (savedAt = 서버가 저장한 시각)
//   failed  저장 실패 (TODO 3단계: 재시도 큐·백오프)
export default function useExamAnswers(examId) {
  const [answers, setAnswers] = useState({}); // 화면에 보여줄 답안 { [문항 id]: 값 }
  const [saveState, setSaveState] = useState({ status: "idle", savedAt: null });

  // 아래 값들은 화면에 보이지 않고, 타이머·비동기 응답 안에서 항상 최신 값을 읽어야 해서 ref로 둔다
  const latestRef = useRef({ version: 0, answers: {} }); // 가장 최근 답안
  const savedVersionRef = useRef(0); // 서버에 저장된 version
  const failCountRef = useRef(0); // 마지막 성공 이후 저장 실패 횟수 (서버가 관리자 현황용으로 누적)
  const timerRef = useRef(null); // 저장 예약 타이머
  const savingRef = useRef(false); // 저장 요청이 진행 중인지
  const flushAgainRef = useRef(false); // 저장 중에 저장 요청이 또 들어왔는지

  // 최신 답안을 서버에 저장한다 (이미 저장된 version이면 아무것도 안 함)
  const flush = useCallback(async () => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    if (savingRef.current) {
      // 요청을 겹쳐 보내지 않고, 진행 중인 저장이 끝나면 이어서 한 번 더 저장한다
      flushAgainRef.current = true;
      return;
    }

    savingRef.current = true;
    try {
      do {
        flushAgainRef.current = false;
        const { version, answers: snapshot } = latestRef.current;
        if (version <= savedVersionRef.current) break;

        setSaveState((prev) => ({ ...prev, status: "saving" }));
        try {
          const res = await saveAnswers(examId, { version, answers: snapshot, saveFailCount: failCountRef.current });
          savedVersionRef.current = version;
          failCountRef.current = 0;
          // 저장하는 동안 또 입력했다면 아직 저장 대기 상태
          const hasNewer = latestRef.current.version > version;
          setSaveState({ status: hasNewer ? "pending" : "saved", savedAt: res?.savedAt ?? null });
        } catch {
          failCountRef.current += 1;
          setSaveState((prev) => ({ ...prev, status: "failed" }));
          break;
        }
      } while (flushAgainRef.current);
    } finally {
      savingRef.current = false;
    }
  }, [examId]);

  // 서버 답안과 이 브라우저의 답안 중 version이 높은 쪽으로 복원한다
  // server: getAnswers 응답 { version, answers, savedAt }
  const restore = useCallback(
    (server) => {
      const serverVersion = server?.version ?? 0;
      const local = loadLocalAnswers(examId);
      const useLocal = Boolean(local) && local.version > serverVersion;
      const chosen = useLocal ? local : { version: serverVersion, answers: server?.answers ?? {} };

      latestRef.current = { version: chosen.version, answers: chosen.answers };
      savedVersionRef.current = serverVersion;
      setAnswers(chosen.answers);
      setSaveState({ status: server?.savedAt ? "saved" : "idle", savedAt: server?.savedAt ?? null });

      // 서버에 못 올라간 답안이 이 브라우저에 있으면 바로 저장
      if (useLocal) flush();
    },
    [examId, flush],
  );

  // 한 문항의 답 바꾸기
  // immediate: 기다리지 않고 바로 저장한다 (객관식처럼 한 번에 답이 끝나는 입력)
  const setAnswer = useCallback(
    (questionId, value, { immediate = false } = {}) => {
      const next = {
        version: latestRef.current.version + 1,
        answers: { ...latestRef.current.answers, [questionId]: value },
      };
      latestRef.current = next;
      setAnswers(next.answers);
      // 서버 저장과 상관없이 바로 보관 (새로고침·네트워크 장애 대비)
      setJSON(STORAGE_KEYS.answers(examId), { loginId: currentLoginId(), ...next });

      if (immediate) {
        flush(); // 예약된 저장도 취소하고 지금 답안까지 한 번에 저장한다
        return;
      }
      setSaveState((prev) => ({ ...prev, status: "pending" }));
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, SAVE_DELAY_MS); // 입력이 이어지면 계속 뒤로 미룬다 (디바운스)
    },
    [examId, flush],
  );

  // 화면을 떠날 때 저장 대기 중인 답안이 있으면 바로 저장
  useEffect(() => {
    const timer = timerRef;
    return () => {
      if (timer.current) flush();
    };
  }, [flush]);

  // saveNow: 기다리지 않고 지금 저장 (단답형 입력칸을 벗어날 때 등)
  return { answers, setAnswer, restore, saveState, saveNow: flush };
}
