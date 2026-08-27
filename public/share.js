/**
 * Share links carry the entire quiz in the URL fragment, so a quiz can be sent
 * to anyone without a database and without the server ever seeing it. Gzip
 * keeps a typical quiz link around 1.5-2 KB; browsers without CompressionStream
 * fall back to plain base64.
 */

import { validateQuiz } from "./quiz-core.js";

const GZIP = "g";
const PLAIN = "p";

/** base64url — safe in a URL fragment without percent-encoding. */
function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text) {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function pipeThrough(bytes, stream) {
  const response = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await response.arrayBuffer());
}

/** Only the fields a player needs — drops savedAt and other local bookkeeping. */
function shareable(quiz) {
  return {
    title: quiz.title,
    subtitle: quiz.subtitle,
    emoji: quiz.emoji,
    results: quiz.results,
    questions: quiz.questions,
    source: quiz.source,
  };
}

export async function encodeQuiz(quiz) {
  const json = new TextEncoder().encode(JSON.stringify(shareable(quiz)));

  if (typeof CompressionStream === "function") {
    const gzipped = await pipeThrough(json, new CompressionStream("gzip"));
    return GZIP + toBase64Url(gzipped);
  }
  return PLAIN + toBase64Url(json);
}

export async function decodeQuiz(payload) {
  const format = payload[0];
  const bytes = fromBase64Url(payload.slice(1));

  let json;
  if (format === GZIP) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("This browser cannot read compressed share links.");
    }
    json = await pipeThrough(bytes, new DecompressionStream("gzip"));
  } else if (format === PLAIN) {
    json = bytes;
  } else {
    throw new Error("Unrecognised share link.");
  }

  const quiz = JSON.parse(new TextDecoder().decode(json));

  // A share link is untrusted input: it came in over a URL anyone can edit.
  // Reject anything that is not a well-formed, playable quiz before the UI
  // renders it. (The UI only ever sets textContent, never innerHTML.)
  const problems = validateQuiz(quiz);
  if (problems.length > 0) {
    throw new Error(`Shared quiz is not playable: ${problems.join("; ")}`);
  }
  return quiz;
}
