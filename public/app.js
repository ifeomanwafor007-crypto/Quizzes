import { scoreQuiz, validateQuiz } from "./quiz-core.js";
import { encodeQuiz, decodeQuiz } from "./share.js";

const $ = (id) => document.getElementById(id);

const STORE_KEY = "vibecheck:quizzes";
const KEY_STORE = "vibecheck:apiKey";
const MAX_SHELF = 8;

const SUGGESTIONS = [
  "which friend group type are you",
  "what kind of texter are you",
  "which houseplant matches your personality",
  "what type of coworker are you",
  "which era of the internet raised you",
  "what kind of driver are you, really",
];

const LOADING_LINES = [
  "Consulting the vibes",
  "Writing questions nobody asked for",
  "Inventing four personalities",
  "Making it slightly too accurate",
  "Assigning emoji with great care",
];

const state = {
  quiz: null,
  answers: [],
  index: 0,
  apiKey: null,
  serverHasKey: false,
};

/* ------------------------------------------------------------------ screens */

function show(name) {
  for (const el of document.querySelectorAll(".screen")) {
    el.classList.toggle("is-active", el.dataset.screen === name);
  }
  window.scrollTo({ top: 0, behavior: "instant" });
}

let toastTimer;
function toast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.classList.toggle("is-error", isError);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 5000);
}

/* -------------------------------------------------------------- local store */

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or full storage — the app works without the shelf */
  }
}

function rememberQuiz(quiz) {
  const shelf = readJSON(STORE_KEY, []).filter((q) => q.title !== quiz.title);
  shelf.unshift({ ...quiz, savedAt: Date.now() });
  writeJSON(STORE_KEY, shelf.slice(0, MAX_SHELF));
  renderShelf();
}

function renderShelf() {
  const shelf = readJSON(STORE_KEY, []);
  const wrap = $("shelf");
  const list = $("shelf-items");
  list.replaceChildren();

  if (shelf.length === 0) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;

  for (const quiz of shelf) {
    const btn = document.createElement("button");
    btn.className = "shelf-item";
    btn.type = "button";

    const emoji = document.createElement("span");
    emoji.className = "shelf-emoji";
    emoji.textContent = quiz.emoji || "🔮";

    const body = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = quiz.title;
    const meta = document.createElement("span");
    meta.className = "shelf-meta";
    meta.textContent = `${quiz.questions.length} questions · ${
      quiz.source === "ai" ? "AI-written" : "built-in"
    }`;
    body.append(title, document.createElement("br"), meta);

    btn.append(emoji, body);
    btn.addEventListener("click", () => startQuiz(quiz));
    list.append(btn);
  }
}

/* ------------------------------------------------------------------ the API */

async function requestQuiz({ topic, mode }) {
  const headers = { "Content-Type": "application/json" };
  if (state.apiKey) headers["x-user-api-key"] = state.apiKey;

  const res = await fetch("/api/generate", {
    method: "POST",
    headers,
    body: JSON.stringify({ topic, mode }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

async function loadStatus() {
  try {
    const res = await fetch("/api/status");
    const { serverHasKey, model } = await res.json();
    state.serverHasKey = serverHasKey;
    $("model-name").textContent = model;
    const status = $("key-status");
    if (serverHasKey) {
      status.textContent = "Ready — this server has an API key ✓";
      status.classList.add("is-ready");
    } else {
      status.textContent = state.apiKey
        ? "Using your API key ✓"
        : "No API key yet — add one, or play the built-in quiz";
      status.classList.toggle("is-ready", Boolean(state.apiKey));
      if (!state.apiKey) $("key-panel").open = true;
    }
  } catch {
    $("key-status").textContent = "Server unreachable — offline quiz only";
  }
}

/* ----------------------------------------------------------------- generate */

let loadingTimer;
async function makeQuiz(topic, mode) {
  $("loading-topic").textContent = topic
    ? `Writing "${topic}"…`
    : "Loading your quiz…";

  let i = 0;
  $("loading-line").textContent = LOADING_LINES[0];
  clearInterval(loadingTimer);
  loadingTimer = setInterval(() => {
    i = (i + 1) % LOADING_LINES.length;
    $("loading-line").textContent = LOADING_LINES[i];
  }, 2600);

  show("loading");

  try {
    const { quiz, notice } = await requestQuiz({ topic, mode });
    if (notice) toast(notice);
    rememberQuiz(quiz);
    startQuiz(quiz);
  } catch (err) {
    toast(err.message, true);
    show("home");
  } finally {
    clearInterval(loadingTimer);
  }
}

/* --------------------------------------------------------------------- play */

function startQuiz(quiz) {
  const problems = validateQuiz(quiz);
  if (problems.length > 0) {
    toast(`That quiz is not playable: ${problems[0]}`, true);
    show("home");
    return;
  }
  state.quiz = quiz;
  state.answers = new Array(quiz.questions.length).fill(null);
  state.index = 0;
  document.title = `${quiz.title} — Vibe Check`;
  renderQuestion();
  show("play");
}

function renderQuestion() {
  const { quiz, index } = state;
  const question = quiz.questions[index];

  $("progress-fill").style.width = `${(index / quiz.questions.length) * 100}%`;
  $("progress-text").textContent = `Question ${index + 1} of ${quiz.questions.length}`;
  $("question-text").textContent = question.text;
  $("prev-question").hidden = index === 0;

  const list = $("options");
  list.replaceChildren();

  question.options.forEach((option, i) => {
    const btn = document.createElement("button");
    btn.className = "option";
    btn.type = "button";
    if (state.answers[index] === i) btn.classList.add("is-chosen");

    const emoji = document.createElement("span");
    emoji.className = "option-emoji";
    emoji.textContent = option.emoji || "•";
    const text = document.createElement("span");
    text.textContent = option.text;

    btn.append(emoji, text);
    btn.addEventListener("click", () => choose(i));
    list.append(btn);
  });
}

function choose(optionIndex) {
  state.answers[state.index] = optionIndex;
  if (state.index < state.quiz.questions.length - 1) {
    state.index += 1;
    renderQuestion();
  } else {
    showResult();
  }
}

/* ------------------------------------------------------------------- result */

function showResult() {
  const { quiz, answers } = state;
  const { result, breakdown } = scoreQuiz(quiz, answers);

  $("result-eyebrow").textContent = quiz.title;
  $("result-emoji").textContent = result.emoji || "✨";
  $("result-name").textContent = result.name;
  $("result-tagline").textContent = result.tagline;
  $("result-description").textContent = result.description;

  const max = Math.max(1, ...breakdown.map((b) => b.score));
  const rows = $("breakdown");
  rows.replaceChildren();

  for (const entry of breakdown) {
    const row = document.createElement("div");
    row.className = "breakdown-row";
    if (entry.id === result.id) row.classList.add("is-winner");

    const emoji = document.createElement("span");
    emoji.textContent = entry.emoji || "•";

    const track = document.createElement("span");
    track.className = "breakdown-track";
    const fill = document.createElement("span");
    fill.style.width = `${(entry.score / max) * 100}%`;
    track.append(fill);

    const label = document.createElement("span");
    label.textContent = entry.name;
    label.style.fontSize = "0.8rem";

    row.append(emoji, track, label);
    rows.append(row);
  }

  $("share-hint").textContent = "";
  show("result");
}

/* -------------------------------------------------------------------- share */

async function shareQuiz() {
  const { quiz } = state;
  const hint = $("share-hint");
  hint.textContent = "Packing the quiz into a link…";

  try {
    const url = `${location.origin}${location.pathname}#q=${await encodeQuiz(quiz)}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: quiz.title, text: quiz.subtitle, url });
        hint.textContent = "Shared.";
        return;
      } catch (err) {
        if (err?.name === "AbortError") {
          hint.textContent = "";
          return;
        }
        // Sharing unavailable in this context — fall through to the clipboard.
      }
    }

    await navigator.clipboard.writeText(url);
    hint.textContent = "Link copied — the whole quiz travels inside it.";
  } catch {
    hint.textContent = "Could not create a share link in this browser.";
  }
}

/** A quiz arriving in the URL fragment — someone opened a shared link. */
async function loadFromHash() {
  const match = location.hash.match(/^#q=(.+)$/);
  if (!match) return false;

  try {
    const quiz = await decodeQuiz(match[1]);
    rememberQuiz(quiz);
    startQuiz(quiz);
    return true;
  } catch {
    toast("That share link is damaged or incomplete.", true);
    history.replaceState(null, "", location.pathname);
    return false;
  }
}

/* --------------------------------------------------------------------- wire */

function goHome() {
  state.quiz = null;
  document.title = "Vibe Check — AI quiz maker";
  if (location.hash) history.replaceState(null, "", location.pathname);
  show("home");
}

function cycleHeadline() {
  const el = $("topic-cycler");
  const words = ["anything", "your friends", "your group chat", "3am decisions"];
  let i = 0;
  setInterval(() => {
    i = (i + 1) % words.length;
    el.style.opacity = "0";
    setTimeout(() => {
      el.textContent = words[i];
      el.style.opacity = "1";
    }, 220);
  }, 3200);
  el.style.transition = "opacity 0.22s ease";
}

function renderSuggestions() {
  const wrap = $("suggestions");
  for (const topic of SUGGESTIONS) {
    const chip = document.createElement("button");
    chip.className = "chip";
    chip.type = "button";
    chip.textContent = topic;
    chip.addEventListener("click", () => {
      $("topic").value = topic;
      makeQuiz(topic);
    });
    wrap.append(chip);
  }
}

function init() {
  state.apiKey = localStorage.getItem(KEY_STORE) || null;
  if (state.apiKey) {
    $("api-key").value = state.apiKey;
    $("key-remember").checked = true;
  }

  renderSuggestions();
  renderShelf();
  cycleHeadline();
  loadStatus();

  $("topic-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const topic = $("topic").value.trim();
    if (topic) makeQuiz(topic);
  });

  $("play-offline").addEventListener("click", () => makeQuiz("", "offline"));

  $("key-save").addEventListener("click", () => {
    const key = $("api-key").value.trim();
    state.apiKey = key || null;

    if (key && $("key-remember").checked) {
      localStorage.setItem(KEY_STORE, key);
    } else {
      localStorage.removeItem(KEY_STORE);
    }

    toast(key ? "Key set for this session." : "Key cleared.");
    loadStatus();
  });

  $("quit-quiz").addEventListener("click", goHome);
  $("new-quiz").addEventListener("click", goHome);

  $("prev-question").addEventListener("click", () => {
    if (state.index > 0) {
      state.index -= 1;
      renderQuestion();
    }
  });

  $("retake").addEventListener("click", () => startQuiz(state.quiz));
  $("share-result").addEventListener("click", shareQuiz);

  window.addEventListener("hashchange", () => {
    if (!location.hash) goHome();
    else loadFromHash();
  });

  loadFromHash();
}

init();
