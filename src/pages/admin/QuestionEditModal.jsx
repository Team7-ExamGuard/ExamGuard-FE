import { useState } from "react";
import ErrorMessage from "../../components/ErrorMessage";
import Modal from "../../components/Modal";
import { EMPTY_OPTIONS, QUESTION_TYPE_LABEL } from "./question";

// 문항 추가·수정 창
//   number   몇 번 문항인지 (새 문항이면 null)
//   question 고칠 문항 { type, content, options, answer }
//   onSave   확인을 누르면 고친 문항을 넘긴다
//   onCancel 취소·Esc
export default function QuestionEditModal({ number, question, onSave, onCancel }) {
  const isChoice = question.type === "MULTIPLE_CHOICE";
  const [type, setType] = useState(question.type);
  const [content, setContent] = useState(question.content ?? "");
  // 유형을 바꿨다가 돌아와도 입력한 값이 남도록 유형별로 따로 들고 있는다
  const [options, setOptions] = useState(isChoice ? (question.options ?? EMPTY_OPTIONS) : EMPTY_OPTIONS);
  const [choiceAnswer, setChoiceAnswer] = useState(isChoice ? question.answer : null);
  const [shortAnswer, setShortAnswer] = useState(isChoice ? "" : (question.answer ?? ""));
  const [error, setError] = useState("");

  const changeOption = (index, value) => setOptions((prev) => prev.map((o, i) => (i === index ? value : o)));

  // 임시 저장 단계라 내용만 확인한다. 보기·정답은 공개할 때 확인
  const save = () => {
    if (!content.trim()) {
      setError("문항 내용을 입력하세요.");
      return;
    }
    onSave(
      type === "MULTIPLE_CHOICE"
        ? { type, content, options, answer: choiceAnswer }
        : { type, content, options: null, answer: shortAnswer },
    );
  };

  return (
    <Modal
      title={number ? `${number}번 문항 수정` : "문항 추가"}
      onClose={onCancel}
      wide
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            취소
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            확인
          </button>
        </>
      }
    >
      <div className="question-form">
        <fieldset className="question-types">
          <legend>유형</legend>
          <div className="question-type-options">
            {Object.entries(QUESTION_TYPE_LABEL).map(([value, label]) => (
              <label key={value} className={type === value ? "question-type-option is-selected" : "question-type-option"}>
                <input
                  type="radio"
                  name="question-type"
                  value={value}
                  checked={type === value}
                  onChange={() => setType(value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="field">
          문항 내용
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="예: 다음 중 유리수가 아닌 것은?"
            rows={3}
            autoFocus
          />
        </label>

        {type === "MULTIPLE_CHOICE" ? (
          <fieldset className="question-options">
            <legend>보기 (정답 하나를 골라 주세요)</legend>
            {options.map((option, i) => (
              <div key={i} className="question-option">
                <input
                  type="radio"
                  name="question-answer"
                  checked={choiceAnswer === i}
                  onChange={() => setChoiceAnswer(i)}
                  aria-label={`${i + 1}번 보기를 정답으로`}
                />
                <span className="question-option-no" aria-hidden="true">
                  {i + 1}
                </span>
                <input
                  value={option}
                  onChange={(e) => changeOption(i, e.target.value)}
                  placeholder={`${i + 1}번 보기`}
                  aria-label={`${i + 1}번 보기`}
                />
              </div>
            ))}
          </fieldset>
        ) : (
          <label className="field">
            정답
            <input value={shortAnswer} onChange={(e) => setShortAnswer(e.target.value)} placeholder="예: 1/3" />
          </label>
        )}

        <ErrorMessage>{error}</ErrorMessage>
      </div>
    </Modal>
  );
}
