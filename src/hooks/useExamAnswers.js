import { useCallback, useEffect, useRef, useState } from "react";
import { getAnswers, saveAnswers, submitExam } from "../api/studentExam";
import { getJSON, remove, setJSON, STORAGE_KEYS } from "../utils/storage";

export const SAVE_DELAY_MS = 2000; // 마지막 입력 후 이만큼 지나면 서버에 저장 (명세: 2~3초)
const RETRY_FIRST_MS = 1000; // 저장 실패 후 첫 재시도까지 기다리는 시간
const RETRY_MAX_MS = 30000; // 재시도 간격은 이보다 길어지지 않는다

// 연속 failCount번 실패했을 때 다음 재시도까지 기다릴 시간 (백오프)
// 1초, 2초, 4초, 8초, 16초, 30초, 30초, ... 실패가 이어질수록 서버를 덜 두드린다
export const retryDelay = (failCount) => Math.min(RETRY_FIRST_MS * 2 ** (failCount - 1), RETRY_MAX_MS);

// 다시 보내면 성공할 수도 있는 실패인지 (네트워크 끊김 = status 0, 서버 일시 오류 = 5xx)
// 시험 종료·이미 제출 같은 실패는 다시 보내도 똑같이 실패하니 재시도하지 않는다
const isRetryable = (err) => err?.status === 0 || err?.status >= 500;

const currentLoginId = () => getJSON(STORAGE_KEYS.USER)?.loginId ?? null;

// 이 브라우저에 남아 있는 내 답안 { loginId, version, answers }
// 같은 브라우저에서 다른 학생이 응시한 기록은 무시한다
function loadLocalAnswers(examId) {
  const saved = getJSON(STORAGE_KEYS.answers(examId));
  return saved?.loginId === currentLoginId() ? saved : null;
}

// 시험 답안 관리: 입력할 때마다 localStorage에 바로 보관하고, 입력이 멈추면 서버에 저장한다.
// 저장에 실패하면 점점 간격을 늘려 가며 다시 시도하고, 인터넷이 다시 연결되면 바로 저장한다.
//
// version: 답을 바꿀 때마다 1씩 올라가는 번호. 서버는 지금보다 큰 version만 받아서
// 오래된 답안이 새 답안을 덮어쓰지 못하게 한다.
//
// saveState.status
//   idle     아직 바꾼 답이 없음
//   pending  바꾼 답이 있고 저장을 기다리는 중 (입력이 멈추길 기다림)
//   saving   서버에 저장 중
//   saved    서버에 저장됨 (savedAt = 서버가 저장한 시각)
//   retrying 저장에 실패해서 다시 시도하는 중 (성공할 때까지 이 상태)
//   failed   저장에 실패했고 다시 보내도 안 되는 경우 (시험 종료 등)
export default function useExamAnswers(examId) {
  const [answers, setAnswers] = useState({}); // 화면에 보여줄 답안 { [문항 id]: 값 }
  const [savedAnswers, setSavedAnswers] = useState({}); // 서버에 저장된 답안 (저장 실패 문항을 찾을 때 비교용)
  const [saveState, setSaveState] = useState({ status: "idle", savedAt: null });

  // 아래 값들은 화면에 보이지 않고, 타이머·비동기 응답 안에서 항상 최신 값을 읽어야 해서 ref로 둔다
  const latestRef = useRef({ version: 0, answers: {} }); // 가장 최근 답안
  const savedVersionRef = useRef(0); // 서버에 저장된 version
  const failCountRef = useRef(0); // 마지막 성공 이후 저장 실패 횟수 (서버가 관리자 현황용으로 누적)
  const timerRef = useRef(null); // 다음 저장 예약 타이머 (입력 대기 또는 재시도 대기)
  const savingRef = useRef(false); // 저장 요청이 진행 중인지
  const flushAgainRef = useRef(false); // 저장 중에 저장 요청이 또 들어왔는지
  const activeRef = useRef(false); // 화면에 떠 있는지 (떠난 뒤에는 재시도를 예약하지 않는다)
  const stoppedRef = useRef(false); // 제출 중·제출 후라서 자동 저장을 멈췄는지
  const flushRef = useRef(null); // 재시도 타이머에서 부를 flush (flush 안에서 자기 자신을 바로 쓸 수 없어서)

  // 이 브라우저의 답안 보관 (서버 저장과 상관없이 바로. 새로고침·네트워크 장애 대비)
  const keepLocal = useCallback(
    (latest) => setJSON(STORAGE_KEYS.answers(examId), { loginId: currentLoginId(), ...latest }),
    [examId],
  );

  // 최신 답안을 서버에 저장한다 (이미 저장된 version이면 아무것도 안 함)
  const flush = useCallback(async () => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    if (stoppedRef.current) return; // 제출 중이면 저장하지 않는다 (답안은 제출 요청에 같이 간다)
    if (savingRef.current) {
      // 요청을 겹쳐 보내지 않고, 진행 중인 저장이 끝나면 이어서 한 번 더 저장한다
      flushAgainRef.current = true;
      return;
    }

    savingRef.current = true;
    let resynced = false; // 이번 저장에서 서버 version에 맞춘 적이 있는지 (한 번만)
    try {
      do {
        flushAgainRef.current = false;
        const { version, answers: snapshot } = latestRef.current;
        if (version <= savedVersionRef.current || stoppedRef.current) break;

        // 재시도 중이면 성공할 때까지 "재시도 중"을 그대로 보여준다
        setSaveState((prev) => (prev.status === "retrying" ? prev : { ...prev, status: "saving" }));
        try {
          const res = await saveAnswers(examId, { version, answers: snapshot, saveFailCount: failCountRef.current });
          savedVersionRef.current = version;
          failCountRef.current = 0;
          setSavedAnswers(snapshot);
          // 저장하는 동안 또 입력했다면 아직 저장 대기 상태
          const hasNewer = latestRef.current.version > version;
          setSaveState({ status: hasNewer ? "pending" : "saved", savedAt: res?.savedAt ?? null });
        } catch (err) {
          if (err?.code === "STALE_VERSION" && !resynced) {
            // 다른 탭 등에서 더 큰 version을 이미 저장함 → 서버 version 다음 번호로 지금 화면의 답안을 다시 저장
            resynced = true;
            const server = await getAnswers(examId); // 실패하면 아래 catch 없이 바깥으로 → 일반 실패와 같이 처리
            savedVersionRef.current = server.version;
            setSavedAnswers(server.answers ?? {});
            latestRef.current = { ...latestRef.current, version: Math.max(latestRef.current.version, server.version + 1) };
            keepLocal(latestRef.current);
            flushAgainRef.current = true;
            continue;
          }
          throw err;
        }
      } while (flushAgainRef.current);
    } catch (err) {
      failCountRef.current += 1;
      const retry = isRetryable(err) && activeRef.current && !stoppedRef.current;
      setSaveState((prev) => ({ ...prev, status: retry ? "retrying" : "failed" }));
      if (retry) timerRef.current = setTimeout(() => flushRef.current(), retryDelay(failCountRef.current));
    } finally {
      savingRef.current = false;
    }
  }, [examId, keepLocal]);

  // 서버 답안과 이 브라우저의 답안 중 version이 높은 쪽으로 복원한다
  // server: getAnswers 응답 { version, answers, savedAt }
  const restore = useCallback(
    (server) => {
      const serverVersion = server?.version ?? 0;
      const serverAnswers = server?.answers ?? {};
      const local = loadLocalAnswers(examId);
      const useLocal = Boolean(local) && local.version > serverVersion;
      const chosen = useLocal ? local : { version: serverVersion, answers: serverAnswers };

      latestRef.current = { version: chosen.version, answers: chosen.answers };
      savedVersionRef.current = serverVersion;
      setAnswers(chosen.answers);
      setSavedAnswers(serverAnswers);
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
      keepLocal(next);

      if (immediate) {
        flush(); // 예약된 저장도 취소하고 지금 답안까지 한 번에 저장한다
        return;
      }
      // 재시도 중이면 "재시도 중"을 유지 (아직 실패가 해결되지 않았으니까)
      setSaveState((prev) => (prev.status === "retrying" ? prev : { ...prev, status: "pending" }));
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, SAVE_DELAY_MS); // 입력이 이어지면 계속 뒤로 미룬다 (디바운스)
    },
    [flush, keepLocal],
  );

  // 최종 제출: 자동 저장을 멈추고 지금 답안(가장 최근 version)을 제출한다
  // 성공하면 이 브라우저의 보관본을 지우고 { ...서버 응답, answers: 제출한 답안 }을 돌려준다
  // 실패하면 에러를 그대로 던진다 (처리는 화면에서)
  const submit = useCallback(async () => {
    stoppedRef.current = true;
    clearTimeout(timerRef.current);
    timerRef.current = null;
    try {
      const { version, answers: latest } = latestRef.current;
      const res = await submitExam(examId, { version, answers: latest });
      remove(STORAGE_KEYS.answers(examId)); // 제출했으니 더 보관할 필요 없다
      return { ...res, answers: latest };
    } catch (err) {
      stoppedRef.current = false; // 제출하지 못했으니 다시 자동 저장할 수 있게
      throw err;
    }
  }, [examId]);

  // 재시도 타이머가 항상 최신 flush를 부르도록
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    const active = activeRef;
    const timer = timerRef;
    active.current = true;

    // 인터넷이 다시 연결되면 재시도 차례를 기다리지 않고 바로 저장
    const saveWhenOnline = () => {
      if (latestRef.current.version > savedVersionRef.current) flush();
    };
    window.addEventListener("online", saveWhenOnline);

    return () => {
      active.current = false;
      window.removeEventListener("online", saveWhenOnline);
      // 화면을 떠날 때 저장 대기 중인 답안이 있으면 바로 저장 (실패해도 답안은 이 브라우저에 남아 있다)
      if (timer.current) flush();
    };
  }, [flush]);

  // 서버에 저장하지 못한 문항인지 (저장 실패 상태에서, 서버에 저장된 답과 지금 답이 다르면)
  const failing = saveState.status === "retrying" || saveState.status === "failed";
  const isSaveFailed = (questionId) => failing && answers[questionId] !== savedAnswers[questionId];

  // saveNow: 기다리지 않고 지금 저장 (단답형 입력칸을 벗어날 때 등)
  return { answers, setAnswer, restore, saveState, saveNow: flush, isSaveFailed, submit };
}
