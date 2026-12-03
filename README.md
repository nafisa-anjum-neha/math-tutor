# MathMate — AI Math & Engineering Tutor with Voice Explanations

Upload up to **200 photos** of problems (handwritten or printed) — math or engineering: algebra,
calculus, circuits, mechanics, thermodynamics, fluids, structures, and more. MathMate solves every
photo step by step, **reads the explanation aloud**, and lets you **ask follow-up questions** — like
a personal tutor sitting next to you.

**Works out of the box — no API key, no sign-up, nothing for students to configure.**

## Features

- 📸 **Batch uploads** — drag & drop up to 200 photos per session (auto-compressed before upload)
- 🧮 **Step-by-step solutions** — every step shown, final answer highlighted, multiple problems per photo supported
- ⚙️ **Engineering-ready** — circuits (Ohm/KVL), mechanics (F=ma, moments), structures, thermo, fluids — with units and named formulas
- 🔊 **Voice explanations** — play/pause/stop per photo, "Play all" queue, adjustable voice & speed
- 💬 **Ask the tutor** — follow-up chat on every solution ("why did we subtract 7?", "give me a similar example"), with read-aloud replies; also available when a photo can't be solved
- ⚡ **Parallel solving** — 3 photos processed at once with live progress, stop/retry anytime
- 🔇 **Zero-config for students** — no API banners, no keys, no settings needed to use the app

## Setup

```bash
npm install
npm run dev
```

Open http://localhost:3000 — that's it. Solving works immediately (see "How it works").

**Optional:** add an OpenAI key to `.env.local` for higher quality:

```
OPENAI_API_KEY=sk-your-key-here
```

A key unlocks **handwriting and diagram** solving (the keyless tier reads printed text via Windows
OCR), removes free-tier rate limits, and speeds up batches. Get one at
https://platform.openai.com/api-keys — or paste it in the app's ⚙ Settings (session only).

## How it works

Each photo goes through the best available backend, automatically:

1. **Dry-run mode** (Settings toggle) — returns a labeled sample solution instantly; used for testing the UI/voice flow.
2. **OpenAI vision** (when a key is configured) — reads handwriting, diagrams, and printed text directly from the photo. Best quality.
3. **Keyless tier** (default, zero config) — Windows' built-in OCR reads the printed text from the photo, then a free AI relay solves it and writes the spoken explanation.

Failures are honest: unreadable photos and service outages show a clear message with a **Retry**
button — never a fake answer.

**Conversation:** every solved card (and every failed card) has **💬 Ask the tutor** — the reply is
generated with the full solution (or extracted photo text) as context, and can be read aloud.

**Voice:** all explanations are read by your browser's own Web Speech API — free, offline, private.

## Configuration

| Env var          | Default       | Purpose                                   |
| ---------------- | ------------- | ----------------------------------------- |
| `OPENAI_API_KEY` | — (optional)  | Unlocks vision solving + higher rate limits |
| `OPENAI_MODEL`   | `gpt-4o-mini` | Model when a key is set (changeable in UI)|

## Production build

```bash
npm run build
npm start
```

## Limits & notes

- **Keyless tier rate limit:** the free AI relay allows **1 request every 45 seconds per IP**.
  The app honors this automatically (it waits out the cooldown), but a 200-photo batch without a key
  will be slow — add a key for real batches. Photos solve fine one-at-a-time keyless.
- **Handwriting & diagrams** need the vision tier (a key). The keyless OCR tier reads printed text.
- Photos are **never stored** on a server; each is sent for solving and discarded. OCR runs locally
  on your machine.
- With a key: 200 photos ≈ 200 API calls, a few cents total on `gpt-4o-mini` — see
  https://platform.openai.com/usage
- HEIC photos (iPhone) depend on browser decode support — if one fails, export it as JPG/PNG.
