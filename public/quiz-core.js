/**
 * Quiz rules with zero dependencies, shared verbatim by the Node server and
 * the browser so a result computed in one place always matches the other.
 */

/** How many outcomes and questions every generated quiz should have. */
export const RESULT_COUNT = 4;
export const QUESTION_COUNT = 8;
export const OPTIONS_PER_QUESTION = 4;

/**
 * Structural checks the model's JSON must pass before we hand a quiz to a
 * player. Structured outputs guarantee the shape; these guarantee the game
 * is actually playable (every answer scores a real outcome, every outcome
 * is reachable).
 */
export function validateQuiz(quiz) {
  const problems = [];

  // Guard the shape first: a quiz can arrive from a share link, which is just
  // a URL anyone could have edited.
  if (!quiz || typeof quiz !== "object") return ["not a quiz object"];
  if (!Array.isArray(quiz.results)) return ["missing results"];
  if (!Array.isArray(quiz.questions)) return ["missing questions"];
  if (quiz.questions.some((q) => !q || !Array.isArray(q.options))) {
    return ["a question has no options"];
  }

  const ids = new Set(quiz.results.map((r) => r?.id));

  if (quiz.results.length < 3) problems.push("needs at least 3 results");
  if (ids.size !== quiz.results.length) problems.push("result ids are not unique");
  if (quiz.questions.length < 4) problems.push("needs at least 4 questions");

  const scored = new Set();
  quiz.questions.forEach((q, i) => {
    if (q.options.length < 2) problems.push(`question ${i + 1} needs 2+ options`);
    q.options.forEach((o) => {
      if (!ids.has(o.resultId)) {
        problems.push(`question ${i + 1} scores unknown result "${o.resultId}"`);
      }
      scored.add(o.resultId);
    });
  });

  for (const id of ids) {
    if (!scored.has(id)) problems.push(`result "${id}" is unreachable`);
  }

  return problems;
}

/**
 * Tally the player's answers. `answers` is an array of option indexes, one per
 * question (or null for skipped). Ties break toward the outcome that was
 * scored earliest, so the result is deterministic and shareable.
 */
export function scoreQuiz(quiz, answers) {
  const tally = new Map(quiz.results.map((r) => [r.id, 0]));
  const firstSeen = new Map();

  answers.forEach((choice, qi) => {
    const option = quiz.questions[qi]?.options[choice];
    if (!option || !tally.has(option.resultId)) return;
    tally.set(option.resultId, tally.get(option.resultId) + 1);
    if (!firstSeen.has(option.resultId)) firstSeen.set(option.resultId, qi);
  });

  let winner = quiz.results[0];
  for (const result of quiz.results) {
    const score = tally.get(result.id);
    const best = tally.get(winner.id);
    if (score > best) {
      winner = result;
    } else if (score === best && score > 0) {
      const a = firstSeen.get(result.id) ?? Infinity;
      const b = firstSeen.get(winner.id) ?? Infinity;
      if (a < b) winner = result;
    }
  }

  return {
    result: winner,
    breakdown: quiz.results.map((r) => ({
      id: r.id,
      name: r.name,
      emoji: r.emoji,
      score: tally.get(r.id),
    })),
  };
}
