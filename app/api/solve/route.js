import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 120;

const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const DATA_URL_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;
const MAX_DATA_URL_LENGTH = 8_000_000; // ~6 MB of image data

const SYSTEM_PROMPT = `You are MathMate, an expert and encouraging math and engineering tutor for students of all levels.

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

// Worked sample returned by dry-run mode so the full flow (progress → solution
// → voice) can be tested without an API key. Clearly flagged as simulated.
const SAMPLE_RESULT = {
  simulated: true,
  subject: 'Algebra',
  problems: [
    {
      problem: 'Solve for x: 3x + 7 = 22',
      steps: [
        {
          title: 'Subtract 7 from both sides',
          detail: '3x + 7 - 7 = 22 - 7   →   3x = 15',
        },
        {
          title: 'Divide both sides by 3',
          detail: '3x ÷ 3 = 15 ÷ 3   →   x = 5',
        },
        {
          title: 'Check your answer',
          detail: 'Substitute x = 5 back into the original equation: 3(5) + 7 = 15 + 7 = 22 ✓',
        },
      ],
      finalAnswer: 'x = 5',
    },
  ],
  explanation:
    "Let's solve this one together. We have three x plus seven equals twenty-two, and our goal is to get x by itself. " +
    'First, subtract seven from both sides — that leaves three x equal to fifteen. ' +
    'Next, divide both sides by three, which gives x equals five. ' +
    'To check, plug five back in: three times five is fifteen, plus seven is twenty-two, and that matches our original equation perfectly. ' +
    'The key idea to remember is to undo each operation attached to x, one step at a time.',
};

function json(body, status = 200) {
  return NextResponse.json(body, { status });
}

/** Extract a JSON object from model output, tolerating extra prose or code fences. */
function parseModelJson(text) {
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

/** Normalize whatever the model returned into our expected result shape. */
function normalizeResult(raw) {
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
    // Fallback: build a spoken script from the steps so voice playback always works.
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

async function callOpenAI({ dataUrl, apiKey, model, attempt = 0 }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Solve every math or engineering problem in this photo.' },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      let detail = '';
      try {
        const errBody = await response.json();
        detail = errBody?.error?.message || '';
      } catch {
        // ignore body parse failures
      }

      // Retry transient failures (rate limits / server errors)
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        return callOpenAI({ dataUrl, apiKey, model, attempt: attempt + 1 });
      }

      const error = new Error(detail);
      error.status = response.status;
      throw error;
    }

    const body = await response.json();
    const text = body?.choices?.[0]?.message?.content;
    const raw = parseModelJson(text);
    if (!raw) {
      const error = new Error('The model returned an unreadable response.');
      error.status = 502;
      throw error;
    }
    return normalizeResult(raw);
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET() {
  return json({ hasKey: Boolean(process.env.OPENAI_API_KEY), defaultModel: DEFAULT_MODEL });
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_request', message: 'Invalid JSON body.' }, 400);
  }

  const apiKey = typeof body.apiKey === 'string' && body.apiKey.trim()
    ? body.apiKey.trim()
    : process.env.OPENAI_API_KEY;
  const model =
    typeof body.model === 'string' && body.model.trim()
      ? body.model.trim()
      : DEFAULT_MODEL;
  const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';

  const dryRun = body.dryRun === true;

  if (!DATA_URL_RE.test(dataUrl) || dataUrl.length > MAX_DATA_URL_LENGTH) {
    return json(
      { error: 'invalid_image', message: 'That image could not be read. Try re-uploading it as JPG or PNG.' },
      400
    );
  }

  // Dry-run mode: skip OpenAI entirely and return a worked sample solution
  // after a realistic delay, so the whole UX can be tested without a key.
  if (dryRun) {
    await new Promise((r) => setTimeout(r, 900 + Math.random() * 900));
    return json({ result: SAMPLE_RESULT, simulated: true });
  }

  if (!apiKey) {
    return json(
      {
        error: 'missing_key',
        message:
          'No API key configured. Add OPENAI_API_KEY=... to .env.local and restart the server, or paste a key in Settings — or switch on dry-run mode in Settings.',
      },
      401
    );
  }

  try {
    const result = await callOpenAI({ dataUrl, apiKey, model });
    return json({ result });
  } catch (err) {
    const status = err.status;
    if (status === 401 || status === 403) {
      return json(
        { error: 'bad_key', message: 'OpenAI rejected the API key. Check that it is correct and has credit.' },
        401
      );
    }
    if (status === 429) {
      return json(
        { error: 'rate_limited', message: 'Hit OpenAI rate limit. Wait a few seconds and press Retry.' },
        429
      );
    }
    if (err.name === 'AbortError') {
      return json({ error: 'timeout', message: 'The solve took too long. Try again.' }, 504);
    }
    console.error('[solve] error:', err);
    return json(
      { error: 'upstream_error', message: err.message || 'Something went wrong while solving. Try again.' },
      status && status >= 400 && status < 600 ? status : 502
    );
  }
}
