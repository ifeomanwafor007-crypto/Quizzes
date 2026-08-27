import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateQuizWithAI, QuizGenerationError, MODEL } from "./generate-ai.js";
import { generateQuizOffline } from "./generate-offline.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const MAX_TOPIC_LENGTH = 200;

/** True when the process has credentials the SDK can resolve on its own. */
const serverHasKey = Boolean(
  process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN,
);

const app = express();
app.use(express.json({ limit: "64kb" }));
app.use(express.static(path.join(here, "..", "public")));

app.get("/api/status", (_req, res) => {
  res.json({ serverHasKey, model: MODEL });
});

app.post("/api/generate", async (req, res) => {
  const topic = String(req.body?.topic ?? "").trim();
  // A player-supplied key is used for this request only. It is never logged,
  // stored, or written to disk — it lives in the request and nowhere else.
  const userKey = String(req.header("x-user-api-key") ?? "").trim() || null;
  const wantsOffline = req.body?.mode === "offline";

  if (!wantsOffline && topic.length === 0) {
    return res.status(400).json({ error: "Give the quiz a topic." });
  }
  if (topic.length > MAX_TOPIC_LENGTH) {
    return res
      .status(400)
      .json({ error: `Keep the topic under ${MAX_TOPIC_LENGTH} characters.` });
  }

  if (wantsOffline || (!userKey && !serverHasKey)) {
    return res.json({
      quiz: generateQuizOffline(topic),
      notice: wantsOffline
        ? null
        : "No API key configured, so here is the built-in quiz. Add a key to generate quizzes on any topic.",
    });
  }

  try {
    const quiz = await generateQuizWithAI(topic, { apiKey: userKey });
    res.json({ quiz, notice: null });
  } catch (err) {
    if (err instanceof QuizGenerationError) {
      console.error(`[generate] ${err.code}: ${err.message}`);
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error("[generate] unexpected error", err);
    res.status(500).json({ error: "Something went wrong generating that quiz." });
  }
});

app.listen(PORT, () => {
  console.log(`Quizzes running at http://localhost:${PORT}`);
  console.log(
    serverHasKey
      ? `Using ${MODEL} with the server's API key.`
      : "No ANTHROPIC_API_KEY set — players can bring their own key, or play the built-in quiz.",
  );
});
