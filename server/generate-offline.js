import { validateQuiz, RESULT_COUNT, QUESTION_COUNT } from "./quiz-schema.js";

/**
 * A no-API-key fallback. It cannot invent a quiz about an arbitrary topic the
 * way Claude can, so it does the honest thing: it builds a real, playable
 * quiz from a fixed archetype set and labels itself as offline in the UI.
 */

const ARCHETYPES = [
  {
    id: "the-planner",
    name: "The Planner",
    emoji: "🗓️",
    tagline: "The reason anything actually happens.",
    description:
      "You are the one with the spreadsheet, the reservation and the backup reservation. Left to itself the group would starve in a car park, and everyone knows it. You would like, just once, for someone else to pick the restaurant.",
  },
  {
    id: "the-instigator",
    name: "The Instigator",
    emoji: "🎲",
    tagline: "Says 'what if we just...' at 11pm.",
    description:
      "Every story that starts with 'so we ended up in another city' starts with you. You have never once checked whether tomorrow is a work day. You are the reason the group has memories instead of routines.",
  },
  {
    id: "the-glue",
    name: "The Glue",
    emoji: "🫂",
    tagline: "Remembers everyone's everything.",
    description:
      "You know whose interview is on Thursday and who is not speaking to whom. You text first. If the group survives a move across the country, it will be because you kept typing into the chat when nobody else did.",
  },
  {
    id: "the-gremlin",
    name: "The Gremlin",
    emoji: "😈",
    tagline: "Chaotic, beloved, slightly feral.",
    description:
      "You reply to sincere messages with a photo of a frog. You are somehow always mid-snack. Nobody can explain why the group would be worse without you, but everyone agrees that it would.",
  },
];

/** Each question lists one option per archetype, in a rotated order. */
const QUESTION_BANK = [
  {
    text: "The group chat has gone quiet for four days. You:",
    answers: {
      "the-planner": { text: "Post three date options and a poll", emoji: "📊" },
      "the-instigator": { text: "Post 'flights are £29 btw'", emoji: "✈️" },
      "the-glue": { text: "Check in on everyone individually", emoji: "💬" },
      "the-gremlin": { text: "Send a cursed photo, no context", emoji: "🐸" },
    },
  },
  {
    text: "It's 9pm and someone suggests one more place. Your instinct:",
    answers: {
      "the-planner": { text: "Check what's open and how we're getting home", emoji: "🚇" },
      "the-instigator": { text: "Already ordering the taxi", emoji: "🚕" },
      "the-glue": { text: "Ask if everyone's actually up for it", emoji: "🤔" },
      "the-gremlin": { text: "Say yes to a place I've never heard of", emoji: "🎰" },
    },
  },
  {
    text: "Your role on a group trip is best described as:",
    answers: {
      "the-planner": { text: "Holder of the itinerary and everyone's passport", emoji: "📁" },
      "the-instigator": { text: "The reason we missed the tour", emoji: "🏃" },
      "the-glue": { text: "Peacekeeper and unofficial group photographer", emoji: "📸" },
      "the-gremlin": { text: "Snack supply and morale hazard", emoji: "🍿" },
    },
  },
  {
    text: "Someone cancels an hour before. You feel:",
    answers: {
      "the-planner": { text: "Mildly betrayed. I moved things for this", emoji: "😤" },
      "the-instigator": { text: "Fine — more room for a better plan", emoji: "🔀" },
      "the-glue": { text: "Worried. Are they okay?", emoji: "🥺" },
      "the-gremlin": { text: "Relieved, honestly, I was in bed", emoji: "🛌" },
    },
  },
  {
    text: "Restaurant bill lands. What happens next?",
    answers: {
      "the-planner": { text: "I've already split it in the app", emoji: "🧮" },
      "the-instigator": { text: "I'll get it, sort me out later", emoji: "💸" },
      "the-glue": { text: "I quietly cover whoever's between jobs", emoji: "🤝" },
      "the-gremlin": { text: "I go to the bathroom", emoji: "🚪" },
    },
  },
  {
    text: "A friend calls you at 2am. Before you answer, you assume:",
    answers: {
      "the-planner": { text: "Something has gone wrong with the plan", emoji: "⚠️" },
      "the-instigator": { text: "Something excellent is happening", emoji: "🎉" },
      "the-glue": { text: "They need to talk", emoji: "☎️" },
      "the-gremlin": { text: "Butt dial. I answer anyway", emoji: "🙃" },
    },
  },
  {
    text: "How does your group describe you when you're not there?",
    answers: {
      "the-planner": { text: "'Nothing would happen without them'", emoji: "🧭" },
      "the-instigator": { text: "'They're a menace, in a good way'", emoji: "🔥" },
      "the-glue": { text: "'They're the heart of it'", emoji: "❤️" },
      "the-gremlin": { text: "'We don't know either, but we love them'", emoji: "👻" },
    },
  },
  {
    text: "Pick the group photo you're most likely in:",
    answers: {
      "the-planner": { text: "The organised one at golden hour", emoji: "🌇" },
      "the-instigator": { text: "Blurry, mid-motion, someone's shouting", emoji: "💫" },
      "the-glue": { text: "Everyone squeezed in, my arm holding the camera", emoji: "🤳" },
      "the-gremlin": { text: "The one where I'm doing something in the background", emoji: "🫥" },
    },
  },
];

function rotate(list, by) {
  const n = list.length;
  return list.map((_, i) => list[(i + by) % n]);
}

/**
 * Per-question rotation offsets. Any offset multiset that uses each value
 * equally leaves a player who taps the same position every time on a perfect
 * four-way tie, decided entirely by question one. This one is deliberately
 * lopsided (one 0, two 1s, two 2s, three 3s), so each constant-position
 * strategy lands on a different outcome and wins it outright — while a player
 * answering honestly can still reach any of the four.
 */
const ROTATIONS = [0, 1, 2, 3, 1, 2, 3, 3];

export function generateQuizOffline(topic) {
  const order = ARCHETYPES.map((a) => a.id);

  const questions = QUESTION_BANK.slice(0, QUESTION_COUNT).map((q, i) => ({
    text: q.text,
    // Rotate option order per question so answer position doesn't map to a
    // fixed outcome.
    options: rotate(order, ROTATIONS[i % ROTATIONS.length]).map((id) => ({
      ...q.answers[id],
      resultId: id,
    })),
  }));

  const quiz = {
    title: "Which Friend Group Type Are You?",
    subtitle: "Eight questions. One uncomfortably accurate answer.",
    emoji: "🫂",
    results: ARCHETYPES.slice(0, RESULT_COUNT),
    questions,
    source: "offline",
    requestedTopic: topic || null,
  };

  const problems = validateQuiz(quiz);
  if (problems.length > 0) {
    throw new Error(`Built-in quiz is broken: ${problems.join("; ")}`);
  }
  return quiz;
}
