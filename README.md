# MathMate — AI Math & Engineering Tutor with Voice Explanations

Upload up to **200 photos** of problems (handwritten or printed) — math or engineering: algebra,
calculus, circuits, mechanics, thermodynamics, fluids, structures, and more. MathMate solves every
photo step by step and **reads the explanation aloud** using your browser's built-in voice — like a
personal tutor sitting next to you.

## Features

- 📸 **Batch uploads** — drag & drop up to 200 photos per session (auto-compressed before upload)
- ⚙️ **Engineering-ready** — circuits (Ohm/KVL), mechanics (F=ma, moments), structures, thermo, fluids — with units and named formulas
- 🧮 **Step-by-step solutions** — every step shown, final answer highlighted, multiple problems per photo supported
- 🔊 **Voice explanations** — play/pause/stop per photo, "Play all" queue, adjustable voice & speed
- ⚡ **Parallel solving** — 3 photos processed at once with live progress, stop/retry anytime
- 🔑 **Your key, your call** — server key via `.env.local`, or paste a key in Settings (session-only)

## Setup

1. **Install dependencies** (already done if you cloned with `node_modules`):

   ```bash
   npm install
   ```

2. **Add your OpenAI API key** — edit `.env.local`:

   ```
   OPENAI_API_KEY=sk-your-key-here
   ```

   Get a key at https://platform.openai.com/api-keys

   *(Alternative: skip this and paste the key in the app's Settings panel — it stays in your
   browser's session storage only.)*

3. **Run it:**

   ```bash
   npm run dev
   ```

   Open http://localhost:3000

## Production build

```bash
npm run build
npm start
```

## How it works

1. Photos are compressed in the browser (max 1280px JPEG) — fast uploads, lower token cost.
2. Each photo is sent to `POST /api/solve`, which calls OpenAI's vision model with a tutor persona
   and returns structured JSON: problems → steps → final answer → spoken explanation script.
3. Results stream back with live progress; failures show per-photo Retry buttons.
4. The spoken script is read by the **Web Speech API** (`speechSynthesis`) — free, offline, private.

## Configuration

| Env var          | Default       | Purpose                          |
| ---------------- | ------------- | -------------------------------- |
| `OPENAI_API_KEY` | —             | Your OpenAI API key              |
| `OPENAI_MODEL`   | `gpt-4o-mini` | Default model (changeable in UI)|

## Notes

- Photos are **never stored** on a server; each is sent directly to OpenAI for solving and discarded.
- 200 photos ≈ 200 API calls. With `gpt-4o-mini` that's roughly a few cents total — keep an eye on
  your usage at https://platform.openai.com/usage
- HEIC photos (iPhone) depend on browser decode support — if one fails, export it as JPG/PNG.
