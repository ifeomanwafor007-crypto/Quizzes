import Anthropic, {
  APIConnectionError,
  APIError,
  AuthenticationError,
  PermissionDeniedError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import {
  QuizSchema,
  validateQuiz,
  RESULT_COUNT,
  QUESTION_COUNT,
  OPTIONS_PER_QUESTION,
} from "./quiz-schema.js";

export const MODEL = "claude-opus-5";

/**
 * Byte-stable across requests; only the user's topic varies, and it lives in
 * the user turn. (No cache_control: this prefix sits under the model's minimum
 * cacheable length, so a breakpoint here would never produce a cache read.)
 */
const SYSTEM_PROMPT = `You write "which one are you?" personality quizzes — the kind friends send each other.

Your job: turn a topic into a playable multiple-choice quiz.

Rules for the outcomes:
- Write exactly ${RESULT_COUNT} outcomes. Each is a distinct personality type, not a ranking — nobody should feel like they got the "bad" one.
- Give each a name people would happily screenshot, plus a tagline and 2-3 sentences that feel specific enough to be a little uncanny.

Rules for the questions:
- Write exactly ${QUESTION_COUNT} questions, each with exactly ${OPTIONS_PER_QUESTION} options.
- Ask about concrete situations and small habits, never "are you an extrovert?". The fun is in a mundane scenario that quietly reveals something.
- Each option maps to exactly one outcome's id. Across the whole quiz, spread the mapping evenly so every outcome is winnable — roughly ${QUESTION_COUNT / RESULT_COUNT} options per outcome per question set, and never put two options for the same outcome in one question.
- Vary which outcome each option position favours, so a player can't get a result by always clicking the first answer.
- Options are written in the player's own voice ("I'd reply in 4 seconds flat"), not as labels.

Tone: warm, funny, a little chaotic. Observational, never mean. No stereotypes about real groups of people, no comments on appearance, health, or anything a player would be hurt to be handed. If the topic is about a real named person, write about the archetype rather than the individual.`;

function buildClient(apiKey) {
  // A caller-supplied key wins; otherwise the SDK resolves ANTHROPIC_API_KEY,
  // ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile from the environment.
  return apiKey ? new Anthropic({ apiKey }) : new Anthropic();
}

export class QuizGenerationError extends Error {
  constructor(message, { status = 502, code = "generation_failed" } = {}) {
    super(message);
    this.name = "QuizGenerationError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Ask Claude for a quiz about `topic`. Returns the parsed quiz object.
 * Throws QuizGenerationError with a player-readable message on failure.
 */
export async function generateQuizWithAI(topic, { apiKey } = {}) {
  const client = buildClient(apiKey);

  let response;
  try {
    response = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      thinking: { type: "adaptive" },
      output_config: {
        effort: "medium",
        format: zodOutputFormat(QuizSchema),
      },
      messages: [
        {
          role: "user",
          content: `Write the quiz for this topic:\n\n${topic}`,
        },
      ],
    });
  } catch (err) {
    throw toFriendlyError(err);
  }

  if (response.stop_reason === "refusal") {
    throw new QuizGenerationError(
      "Claude declined to write a quiz on that topic. Try a different one.",
      { status: 422, code: "refused" },
    );
  }

  if (response.stop_reason === "max_tokens") {
    throw new QuizGenerationError(
      "The quiz came back truncated. Try a shorter topic.",
      { status: 502, code: "truncated" },
    );
  }

  const quiz = response.parsed_output;
  if (!quiz) {
    throw new QuizGenerationError("Claude's response could not be parsed as a quiz.");
  }

  const problems = validateQuiz(quiz);
  if (problems.length > 0) {
    throw new QuizGenerationError(
      `The generated quiz was not playable: ${problems.join("; ")}`,
      { code: "invalid_quiz" },
    );
  }

  return { ...quiz, source: "ai", model: response.model };
}

function toFriendlyError(err) {
  if (err instanceof AuthenticationError) {
    return new QuizGenerationError(
      "That API key was rejected by the Anthropic API.",
      { status: 401, code: "bad_key" },
    );
  }
  if (err instanceof PermissionDeniedError) {
    return new QuizGenerationError(
      "That API key does not have access to the Messages API.",
      { status: 403, code: "forbidden" },
    );
  }
  if (err instanceof RateLimitError) {
    return new QuizGenerationError(
      "Rate limited by the Anthropic API. Wait a moment and try again.",
      { status: 429, code: "rate_limited" },
    );
  }
  if (err instanceof APIConnectionError) {
    return new QuizGenerationError(
      "Could not reach the Anthropic API. Check your connection.",
      { status: 503, code: "unreachable" },
    );
  }
  if (err instanceof APIError) {
    return new QuizGenerationError(
      `The Anthropic API returned ${err.status ?? "an error"}.`,
      { status: 502, code: "api_error" },
    );
  }
  return new QuizGenerationError(err?.message || "Quiz generation failed.");
}
