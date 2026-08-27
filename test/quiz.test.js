import { test } from "node:test";
import assert from "node:assert/strict";
import { validateQuiz, scoreQuiz } from "../public/quiz-core.js";
import { generateQuizOffline } from "../server/generate-offline.js";
import { QuizSchema } from "../server/quiz-schema.js";

const quiz = generateQuizOffline("test");

test("the built-in quiz is playable", () => {
  assert.deepEqual(validateQuiz(quiz), []);
  assert.equal(quiz.questions.length, 8);
  assert.equal(quiz.results.length, 4);
  for (const q of quiz.questions) assert.equal(q.options.length, 4);
});

test("the built-in quiz matches the schema the model is held to", () => {
  assert.doesNotThrow(() => QuizSchema.parse(quiz));
});

test("every outcome is reachable by some set of answers", () => {
  for (const result of quiz.results) {
    const answers = quiz.questions.map((q) =>
      q.options.findIndex((o) => o.resultId === result.id),
    );
    assert.equal(scoreQuiz(quiz, answers).result.id, result.id);
  }
});

test("tapping the same position every time gives a distinct, decisive result", () => {
  const winners = new Set();

  for (let pick = 0; pick < 4; pick++) {
    const { result, breakdown } = scoreQuiz(quiz, quiz.questions.map(() => pick));
    winners.add(result.id);

    // Decisive means won outright, not on a tie-break.
    const scores = breakdown.map((b) => b.score).sort((a, b) => b - a);
    assert.ok(
      scores[0] > scores[1],
      `always picking option ${pick} ends in a tie (${scores.join("/")})`,
    );
  }

  assert.equal(winners.size, 4, "constant-position strategies collide on an outcome");
});

test("skipped and out-of-range answers are ignored, not crashes", () => {
  assert.doesNotThrow(() => scoreQuiz(quiz, [null, 99, -1, undefined]));
  const { breakdown } = scoreQuiz(quiz, [null, 99, -1]);
  assert.ok(breakdown.every((b) => b.score === 0));
});

test("scoring is deterministic for the same answers", () => {
  const answers = [0, 1, 2, 3, 0, 1, 2, 3];
  const a = scoreQuiz(quiz, answers).result.id;
  const b = scoreQuiz(quiz, answers).result.id;
  assert.equal(a, b);
});

test("validateQuiz rejects malformed and unplayable quizzes", () => {
  assert.deepEqual(validateQuiz(null), ["not a quiz object"]);
  assert.deepEqual(validateQuiz({ results: [] }), ["missing questions"]);
  assert.deepEqual(validateQuiz({ results: "x", questions: [] }), ["missing results"]);

  const orphan = structuredClone(quiz);
  orphan.questions[0].options[0].resultId = "nobody";
  assert.ok(validateQuiz(orphan).some((p) => p.includes("nobody")));

  const unreachable = structuredClone(quiz);
  unreachable.results.push({ id: "ghost", name: "G", emoji: "👻", tagline: "", description: "" });
  assert.ok(validateQuiz(unreachable).some((p) => p.includes("unreachable")));
});
