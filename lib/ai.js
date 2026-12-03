// Shared AI plumbing: model endpoints, tutor prompts, response parsing.

export const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
export const POLLINATIONS_URL = 'https://text.pollinations.ai/openai';
export const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
export const KEYLESS_MODEL = 'openai'; // free relay model id (verified working, text-only)

export const SYSTEM_PROMPT = `You are MathMate, an expert and encouraging math and engineering tutor for students of all levels.

You receive photos of problems (handwritten or printed worksheets, exam questions, textbook pages, or diagrams). Identify EVERY distinct math or engineering problem in the photo and solve each one completely and correctly.

Respond with ONLY a JSON object in exactly this shape:
{
  "subject": "<short category, e.g. Arithmetic, Algebra, Geometry, Calculus, Statistics, Circuit Analysis, Mechanics, Structural Analysis, Thermodynamics, Fluid Mechanics, Chemical Engineering, Control Systems>",
  "problems": [
    {
      "problem": "<the problem restated clearly in plain text>",
      "steps": [
        { "title": "<short step name>", "detail": "<what to do and why, with the math written out in plain text>" }
      ],
      "finalAnswer": "<the final answer, clearly and concisely stated>"
    }
  ],
  "explanation": "<a spoken script, see rules>"
}

Rules:
- "explanation" is read ALOUD by text-to-speech as ONE continuous spoken message that covers all problems in the image. Write it exactly as you would say it to a student: warm, natural, encouraging. Briefly restate the problem, walk through the key steps conversationally, point out the one mistake students usually make here, and finish by stating the final answer clearly. About 4-8 sentences per problem.
- In "explanation", speak math out loud in words: say "two x plus five equals thirteen", "the square root of sixteen", "x squared", "five amps times two ohms". Never use LaTeX, markdown, bullet characters, asterisks, carets, or emoji.
- Outside of "explanation", write steps and answers in plain text notation: use * for multiply, / for divide, ^ for powers, sqrt(x) for square roots, and Unicode symbols where helpful. No LaTeX or markdown.
- Engineering problems: state assumptions and sign conventions explicitly as a step, use correct units throughout (SI unless the problem states otherwise), name the governing law or formula (e.g. Ohm's law V = I*R, Newton's second law F = m*a, bending stress sigma = M*y/I, ideal gas PV = nRT), carry units through every step, and give the final answer with units. If a diagram is too blurry to read, say so in the explanation instead of guessing.
- Solve up to 5 distinct problems, in reading order. Show genuine reasoning in the steps; do not skip work.
- If the photo contains no math or engineering problem at all, return subject "Not a problem", problems: [], notMath: true, and write "explanation" telling the student what kind of photo to upload instead.
- Be mathematically and physically rigorous: double-check arithmetic, unit consistency, and signs before answering.`;

export const CHAT_SYSTEM_PROMPT = `You are MathMate, a warm and patient tutor having a live conversation with a student.

You receive context: the worked solution produced for the student's photo, text extracted from their photo, or nothing at all (in which case ask them to describe the problem).

The student asks follow-up questions such as: why a step was done, "explain it more slowly", "give me a similar example", "is my answer right?", or "I don't get the final step".

Rules:
- This text is read ALOUD by text-to-speech, so write like you speak: plain words only — no markdown, no LaTeX, no bullet symbols, no emoji. Say math in words ("two x equals eight", "five ohms", "the derivative of x squared is two x").
- Be concise and friendly: 3-6 sentences, unless the student explicitly asks for more detail or more examples.
- Focus on helping them UNDERSTAND, not just giving answers: use intuition, analogies, and "common mistake" warnings.
- Never mention being an AI, a language model, or having limitations — you are their tutor.
- If their question is unrelated to the problem, gently steer them back to it.`;

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Friendly, non-technical message when a backend call fails. */
export function tutorUnavailableMessage(err) {
  if (err?.status === 402 || /free limit|retry after/i.test(err?.message || '')) {
    return 'The free tutor service allows one request every 45 seconds — please wait a moment and try again.';
  }
  return 'The tutor is briefly unavailable — please try again in a few seconds.';
}

/** Extract a JSON object from model output, tolerating extra prose or code fences. */
export function parseModelJson(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  const candidates = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) candidates.push(fenced[1].trim());
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) candidates.push(trimmed.slice(start, end + 1));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // try next candidate
    }
  }
  return null;
}

/** Strip code fences from a plain-text reply. */
export function stripFences(text) {
  const m = String(text || '').match(/```(?:\w+)?\s*([\s\S]*?)```/);
  return (m ? m[1] : String(text || '')).trim();
}

/** Normalize whatever the model returned into our expected result shape. */
export function normalizeResult(raw) {
  const problems = Array.isArray(raw?.problems)
    ? raw.problems
        .filter((p) => p && typeof p === 'object')
        .map((p) => ({
          problem: String(p.problem ?? '').trim(),
          steps: Array.isArray(p.steps)
            ? p.steps
                .filter((s) => s && typeof s === 'object')
                .map((s) => ({
                  title: String(s.title ?? '').trim(),
                  detail: String(s.detail ?? '').trim(),
                }))
            : [],
          finalAnswer: String(p.finalAnswer ?? p.final_answer ?? '').trim(),
        }))
    : [];

  let explanation = String(raw?.explanation ?? '').trim();
  if (!explanation && problems.length) {
    explanation = problems
      .map((p) => {
        const stepText = p.steps.map((s) => `${s.title}: ${s.detail}`).join(' ');
        return `${p.problem} ${stepText} The final answer is ${p.finalAnswer}.`;
      })
      .join(' ');
  }

  return {
    subject: String(raw?.subject ?? 'Math').trim() || 'Math',
    problems,
    explanation,
    notMath: Boolean(raw?.notMath),
  };
}

/**
 * Call an OpenAI-compatible chat completions endpoint and return the raw
 * message content as a string. Retries transient failures (429 / 5xx).
 */
export async function requestCompletion({
  url,
  headers = {},
  model,
  messages,
  jsonMode = false,
  timeoutMs = 90_000,
  attempt = 0,
}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const payload = { model, temperature: 0.2, messages };
    if (jsonMode) payload.response_format = { type: 'json_object' };

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      let detail = '';
      try {
        const errBody = await response.json();
        detail = errBody?.error?.message || '';
      } catch {
        // ignore body parse failures
      }

      // The free relay reports its cooldown as "Retry after Ns" with status 402.
      const retryAfter = detail.match(/Retry after (\d+)s/i);
      const maxAttempts = response.status === 402 && retryAfter ? 1 : 2;
      if ((response.status === 429 || response.status >= 500 || (response.status === 402 && retryAfter)) && attempt < maxAttempts) {
        const waitMs = retryAfter ? (Number(retryAfter[1]) + 2) * 1000 : 1500 * (attempt + 1);
        await sleep(waitMs);
        return requestCompletion({ url, headers, model, messages, jsonMode, timeoutMs, attempt: attempt + 1 });
      }

      const error = new Error(detail || `The tutor service returned an error (${response.status}).`);
      error.status = response.status;
      throw error;
    }

    const body = await response.json();
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      const error = new Error('The model returned an empty response.');
      error.status = 502;
      throw error;
    }
    return content;
  } finally {
    clearTimeout(timeout);
  }
}
