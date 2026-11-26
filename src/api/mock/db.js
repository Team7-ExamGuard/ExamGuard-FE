// mock 서버의 데이터 저장소.
// 새로고침해도 유지되도록 localStorage("mock-db")에 저장한다.
// 초기화: 브라우저 콘솔에서 resetMockDb()

import { getJSON, remove, setJSON } from "../../utils/storage";

const DB_KEY = "mock-db";
const MIN = 60 * 1000;

export const SUBMIT_GRACE_MS = 30 * 1000; // 제출 유예 시간

// 백엔드 계정 시드(V2__seed.sql)와 같은 이름: 원장 1명 + 중등부 원생
export const USERS = [
  { loginId: "student1", password: "1234", name: "김서준", role: "STUDENT" },
  { loginId: "student2", password: "1234", name: "이민준", role: "STUDENT" },
  { loginId: "student3", password: "1234", name: "박도윤", role: "STUDENT" },
  { loginId: "admin", password: "1234", name: "원장", role: "ADMIN" },
];

const iso = (ms) => new Date(ms).toISOString();

// 백엔드 예시 시험(scripts/sample-exams.sql)과 같은 문항. 객관식 answer는 보기 인덱스(0~3)
const QUESTIONS = {
  math: [
    { type: "MULTIPLE_CHOICE", content: "다음 중 유리수가 아닌 것은?", options: ["0.5", "-3", "√2", "2/3"], answer: 2 },
    { type: "SHORT_ANSWER", content: "0.333…을 기약분수로 나타내면?", options: null, answer: "1/3" },
    { type: "MULTIPLE_CHOICE", content: "(-2)³의 값은?", options: ["-8", "-6", "6", "8"], answer: 0 },
  ],
  english: [
    { type: "MULTIPLE_CHOICE", content: "I ___ to the library yesterday. 빈칸에 알맞은 것은?", options: ["go", "goes", "went", "going"], answer: 2 },
    { type: "SHORT_ANSWER", content: '"아름다운"을 뜻하는 영어 단어는?', options: null, answer: "beautiful" },
    { type: "MULTIPLE_CHOICE", content: "She is ___ than her sister. 빈칸에 알맞은 것은?", options: ["tall", "taller", "tallest", "more tall"], answer: 1 },
  ],
  science: [
    { type: "MULTIPLE_CHOICE", content: "물질의 세 가지 상태가 아닌 것은?", options: ["고체", "액체", "기체", "전기"], answer: 3 },
    { type: "SHORT_ANSWER", content: "1기압에서 물이 끓는 온도는 몇 ℃인가?", options: null, answer: "100" },
    { type: "MULTIPLE_CHOICE", content: "식물이 광합성으로 내보내는 기체는?", options: ["산소", "질소", "수소", "이산화탄소"], answer: 0 },
  ],
  korean: [
    {
      type: "MULTIPLE_CHOICE",
      content: '"가랑비에 옷 젖는 줄 모른다"와 뜻이 가까운 것은?',
      options: ["작은 일이 쌓여 큰일이 된다", "말 한마디로 천 냥 빚을 갚는다", "소 잃고 외양간 고친다", "우물 안 개구리"],
      answer: 0,
    },
    { type: "SHORT_ANSWER", content: "소리는 같지만 뜻이 다른 낱말을 무엇이라 하는가?", options: null, answer: "동음이의어" },
    { type: "MULTIPLE_CHOICE", content: "다음 중 품사가 다른 하나는?", options: ["달리다", "먹다", "예쁘다", "읽다"], answer: 2 },
  ],
};

// 문항 id는 시험마다 startId부터 차례로
const questionsOf = (subject, startId) => QUESTIONS[subject].map((q, i) => ({ id: startId + i, ...q }));

// 시각은 처음 만들 때의 현재 시각 기준 (OPEN/PUBLISHED/CLOSED 예시가 모두 보이도록)
function seed() {
  const now = Date.now();
  return {
    nextId: 1000,
    exams: [
      { id: 1, title: "중2 수학 1단원 평가", code: "OPEN01", published: true, startAt: iso(now - 10 * MIN), endAt: iso(now + 50 * MIN), questions: questionsOf("math", 11) },
      { id: 2, title: "중3 영어 월말 테스트", code: "WAIT01", published: true, startAt: iso(now + 3 * MIN), endAt: iso(now + 33 * MIN), questions: questionsOf("english", 21) },
      { id: 3, title: "중1 과학 단원평가", code: null, published: false, startAt: iso(now + 7 * 24 * 60 * MIN), endAt: iso(now + 7 * 24 * 60 * MIN + 60 * MIN), questions: questionsOf("science", 31) },
      { id: 4, title: "중2 국어 주간 테스트", code: "DONE01", published: true, startAt: iso(now - 2 * 24 * 60 * MIN), endAt: iso(now - 2 * 24 * 60 * MIN + 30 * MIN), questions: questionsOf("korean", 41) },
    ],
    attempts: [
      // 관리자 현황 화면 예시용 (student1은 비워 둬서 직접 입장해 볼 수 있게)
      { examId: 1, loginId: "student2", status: "IN_PROGRESS", joinedAt: iso(now - 12 * MIN), lastSavedAt: iso(now - 1 * MIN), version: 4, answers: { 11: 2, 12: "1/3" }, saveFailCount: 0, submittedAt: null },
      { examId: 1, loginId: "student3", status: "IN_PROGRESS", joinedAt: iso(now - 11 * MIN), lastSavedAt: iso(now - 3 * MIN), version: 2, answers: { 11: 0 }, saveFailCount: 2, submittedAt: null },
    ],
  };
}

let db = getJSON(DB_KEY) || seed();

export const getDb = () => db;
export const saveDb = () => setJSON(DB_KEY, db);

export function resetMockDb() {
  remove(DB_KEY);
  db = seed();
  saveDb();
}

if (typeof window !== "undefined") window.resetMockDb = resetMockDb;

export function nextId() {
  db.nextId += 1;
  return db.nextId;
}

// 시험 상태는 현재 시각으로 계산
export function examStatus(exam, now = Date.now()) {
  if (!exam.published) return "DRAFT";
  if (now >= Date.parse(exam.endAt)) return "CLOSED";
  if (now >= Date.parse(exam.startAt)) return "OPEN";
  return "PUBLISHED";
}

// 종료(+유예) 후에도 제출하지 않은 응시 중 학생은 마지막 저장 답안으로 제출 처리
// (시작하지 않은 WAITING 학생은 그대로 둔다)
export function finalizeAttempt(attempt, exam, now = Date.now()) {
  if (attempt.status !== "IN_PROGRESS") return;
  if (now >= Date.parse(exam.endAt) + SUBMIT_GRACE_MS) {
    attempt.status = "SUBMITTED";
    attempt.submittedAt = exam.endAt;
  }
}

export function answeredCount(answers) {
  return Object.values(answers).filter((v) => v !== null && v !== undefined && v !== "").length;
}

export function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = () => Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  const used = new Set(db.exams.map((e) => e.code));
  let code = random();
  while (used.has(code)) code = random();
  return code;
}
