// 관리자 문항 편집에서 같이 쓰는 값

export const QUESTION_TYPE_LABEL = {
  MULTIPLE_CHOICE: "객관식",
  SHORT_ANSWER: "단답형",
};

export const EMPTY_OPTIONS = ["", "", "", ""];

// 새 문항의 처음 값
export const newQuestion = () => ({ type: "MULTIPLE_CHOICE", content: "", options: EMPTY_OPTIONS, answer: null });
