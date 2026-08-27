import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeQuiz, decodeQuiz } from "../public/share.js";
import { generateQuizOffline } from "../server/generate-offline.js";

const quiz = generateQuizOffline("test");

test("a quiz survives a round trip through a share link", async () => {
  const payload = await encodeQuiz(quiz);
  const restored = await decodeQuiz(payload);

  assert.equal(restored.title, quiz.title);
  assert.equal(restored.questions.length, quiz.questions.length);
  assert.deepEqual(restored.questions, quiz.questions);
  assert.deepEqual(restored.results, quiz.results);
});

test("share payloads are URL-safe and compressed", async () => {
  const payload = await encodeQuiz(quiz);
  assert.match(payload, /^g[A-Za-z0-9_-]+$/, "expected gzip + base64url");

  const raw = JSON.stringify(quiz).length;
  assert.ok(payload.length < raw, `payload ${payload.length} not smaller than ${raw}`);
});

test("local bookkeeping fields are stripped before sharing", async () => {
  const restored = await decodeQuiz(await encodeQuiz({ ...quiz, savedAt: 123 }));
  assert.equal(restored.savedAt, undefined);
});

test("tampered and unplayable share links are rejected", async () => {
  await assert.rejects(() => decodeQuiz("xNOTAREALPAYLOAD"), /Unrecognised share link/);
  await assert.rejects(() => decodeQuiz("gTOTALLYBROKEN"));

  const broken = structuredClone(quiz);
  broken.questions[0].options[0].resultId = "injected";
  const payload = await encodeQuiz(broken);
  await assert.rejects(() => decodeQuiz(payload), /not playable/);
});
