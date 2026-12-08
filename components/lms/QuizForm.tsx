"use client";

import { useActionState } from "react";
import { submitQuiz, type QuizState } from "@/app/learn/actions";

type Props = {
  lessonId: string;
  questions: { q: string; options: string[] }[];
  passPct: number;
  best?: number;
  attempts?: number;
  passed: boolean;
};

/** Questions only: the answers stay on the server and come back with the result. */
export function QuizForm({ lessonId, questions, passPct, best, attempts, passed }: Props) {
  const [state, action, pending] = useActionState<QuizState, FormData>(submitQuiz, {});
  const result = state.result;

  return (
    <form action={action} className="quiz">
      <input type="hidden" name="lessonId" value={lessonId} />
      <p className="small muted">
        {questions.length} questions. Get {Math.ceil(questions.length * passPct)} right to pass. Retry as often as you like.
        {attempts ? ` Best so far: ${best} of ${questions.length} (${attempts} ${attempts === 1 ? "try" : "tries"}).` : ""}
      </p>

      {questions.map((q, i) => {
        const r = result?.results[i];
        return (
          <fieldset key={i} className={`q${r ? (r.correct ? " right" : " wrong") : ""}`}>
            <legend>{i + 1}. {q.q}</legend>
            {q.options.map((o, j) => (
              <label key={j} className={r && j === r.answer ? "is-answer" : r && j === r.picked ? "is-picked" : undefined}>
                <input type="radio" name={`q${i}`} value={j} required defaultChecked={r?.picked === j} />
                <span>{o}</span>
              </label>
            ))}
            {r && (
              <p className="small q-note">
                {r.correct ? "Correct." : `Not quite. The answer is ${String.fromCharCode(65 + r.answer)}.`} {r.explain}
              </p>
            )}
          </fieldset>
        );
      })}

      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      {result && (
        <p className={`quiz-score ${result.passed ? "pass" : "fail"}`} role="status">
          {result.passed ? "Passed" : "Not passed yet"}: {result.score} of {result.total}.
          {!result.passed && " Review the lesson, then try again."}
        </p>
      )}
      {!result && passed && <p className="quiz-score pass">You have passed this quiz. You can still retake it.</p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Checking…" : result || attempts ? "Submit again" : "Submit answers"}</button>
    </form>
  );
}
