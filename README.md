# Vibe Check

Type a topic — *"which friend group type are you"* — and Claude writes a
multiple-choice personality quiz about it: the questions, the four outcomes,
and the slightly-too-accurate description at the end. Play it, then send the
link to your group chat.

![Result screen](docs/result.png)

## Run it

```bash
npm install
npm start          # http://localhost:3000
```

That works with no API key at all — you'll get the built-in quiz. To generate
quizzes on any topic, give it a key:

```bash
cp .env.example .env   # add your key, then:
ANTHROPIC_API_KEY=sk-ant-... npm start
```

## Three ways to supply a key

The app is happy in all three situations, and tells you which one you're in:

| Setup | What happens |
|---|---|
| `ANTHROPIC_API_KEY` set on the server | Everyone can generate quizzes. The key never leaves the server. |
| No server key, player pastes their own | The key is sent with that one request, used, and discarded. It is never logged or written to disk. Players can opt to keep it in their own browser's `localStorage`. |
| No key anywhere | The built-in "Which Friend Group Type Are You?" quiz plays normally, and the UI says so rather than failing. |

Every call to the Anthropic API goes through this server, including the
bring-your-own-key case. That keeps the key out of the page source and means
there's one code path using the official SDK rather than hand-rolled HTTP in
the browser.

## How a quiz gets made

`POST /api/generate` sends the topic to `claude-opus-5` with a
[structured output](https://docs.claude.com/en/docs/build-with-claude/structured-outputs)
schema (`server/quiz-schema.js`), so the response is guaranteed to be a quiz
object rather than prose that has to be scraped. Adaptive thinking is on;
effort is set to `medium`, which is plenty for the task and keeps the player
waiting less.

Structured outputs guarantee the *shape*. They can't guarantee the quiz is
**playable** — that every answer scores an outcome that exists, and that every
outcome is winnable — so `validateQuiz()` checks those separately and the
request fails loudly rather than handing someone a broken game.

## Sharing

A share link carries the entire quiz, gzipped, in the URL fragment
(`#q=...`, about 2 KB). There is no database and no quiz ID: the server never
sees a shared quiz, and links keep working regardless of what the server does
later.

Because a fragment is just text anyone can edit, an incoming shared quiz is
treated as untrusted — it's re-validated before anything renders, and the UI
only ever sets `textContent`, never `innerHTML`.

## Layout

```
server/
  index.js            Express app + the two API routes
  generate-ai.js      The Claude call, and errors turned into readable messages
  generate-offline.js The no-key built-in quiz
  quiz-schema.js      Zod schemas the model's output is held to
public/
  index.html          All four screens
  app.js              Screens, play loop, key handling, local shelf
  quiz-core.js        Scoring + validation — imported by the browser AND server
  share.js            Gzip/base64url share links
test/
```

`public/quiz-core.js` has no dependencies and is loaded by both sides on
purpose: a result worked out in the browser and one worked out on the server
run the same code, so they can never disagree.

## Tests

```bash
npm test
```

Covers scoring determinism, tie-breaking, every-outcome-reachable, malformed
input, and the share-link round trip (Node has the same `CompressionStream` and
`btoa` the browser uses, so `share.js` is tested directly).
