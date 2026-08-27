import { z } from "zod";

// Scoring and structural validation live in public/ so the browser and the
// server run the exact same code; only the zod schemas are server-side.
export {
  validateQuiz,
  scoreQuiz,
  RESULT_COUNT,
  QUESTION_COUNT,
  OPTIONS_PER_QUESTION,
} from "../public/quiz-core.js";

const slug = z
  .string()
  .describe("Lowercase kebab-case identifier, e.g. 'the-planner'");

export const ResultSchema = z.object({
  id: slug,
  name: z.string().describe("Punchy name for this outcome, 2-4 words"),
  emoji: z.string().describe("A single emoji that captures this outcome"),
  tagline: z.string().describe("One short line the player sees first"),
  description: z
    .string()
    .describe("2-3 warm, specific sentences describing this outcome"),
});

export const OptionSchema = z.object({
  text: z.string().describe("The answer the player picks, written in their voice"),
  emoji: z.string().describe("A single emoji for this option"),
  resultId: slug.describe("Which result id this answer scores a point for"),
});

export const QuestionSchema = z.object({
  text: z.string().describe("The question, playful and concrete"),
  options: z.array(OptionSchema).describe("Multiple-choice answers"),
});

export const QuizSchema = z.object({
  title: z.string().describe("Quiz title, e.g. 'Which Friend Group Type Are You?'"),
  subtitle: z.string().describe("One line of flavour text under the title"),
  emoji: z.string().describe("A single emoji representing the whole quiz"),
  results: z.array(ResultSchema).describe("The possible outcomes"),
  questions: z.array(QuestionSchema).describe("The multiple-choice questions"),
});
