import { NextResponse } from 'next/server';
import {
  OPENAI_URL,
  POLLINATIONS_URL,
  DEFAULT_MODEL,
  KEYLESS_MODEL,
  SYSTEM_PROMPT,
  parseModelJson,
  normalizeResult,
  requestCompletion,
  sleep,
  tutorUnavailableMessage,
} from '@/lib/ai';
import { runOcr } from '@/lib/ocr';

export const runtime = 'nodejs';
export const maxDuration = 120;

const DATA_URL_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;
const MAX_DATA_URL_LENGTH = 8_000_000; // ~6 MB of image data

// Worked sample returned by dry-run mode so the full flow (progress → solution
// → voice) can be tested without any backend. Clearly flagged as simulated.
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

function visionMessages(dataUrl) {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        { type: 'text', text: 'Solve every math or engineering problem in this photo.' },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    },
  ];
}

function ocrMessages(text) {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Text extracted from a student's photo:\n"""\n${text}\n"""\nSolve every math or engineering problem found in that text.`,
    },
  ];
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

  const apiKey =
    typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : process.env.OPENAI_API_KEY;
  const model =
    typeof body.model === 'string' && body.model.trim() ? body.model.trim() : DEFAULT_MODEL;
  const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
  const dryRun = body.dryRun === true;

  if (!DATA_URL_RE.test(dataUrl) || dataUrl.length > MAX_DATA_URL_LENGTH) {
    return json(
      { error: 'invalid_image', message: 'That image could not be read. Try re-uploading it as JPG or PNG.' },
      400
    );
  }

  // Dry-run mode: skip all backends and return a worked sample after a
  // realistic delay, so the whole UX can be tested with nothing configured.
  if (dryRun) {
    await sleep(900 + Math.random() * 900);
    return json({ result: SAMPLE_RESULT, simulated: true });
  }

  // Tier 1 — OpenAI vision: best quality, handles handwriting and diagrams.
  if (apiKey) {
    try {
      const content = await requestCompletion({
        url: OPENAI_URL,
        headers: { Authorization: `Bearer ${apiKey}` },
        model,
        messages: visionMessages(dataUrl),
        jsonMode: true,
      });
      const raw = parseModelJson(content);
      if (!raw) {
        const error = new Error('The model returned an unreadable response.');
        error.status = 502;
        throw error;
      }
      return json({ result: normalizeResult(raw) });
    } catch (err) {
      const status = err.status;
      if (status === 401 || status === 403) {
        return json(
          { error: 'bad_key', message: 'The AI key was rejected. Check that it is correct and has credit.' },
          401
        );
      }
      if (status === 429) {
        return json(
          { error: 'rate_limited', message: 'Hit the AI rate limit. Wait a few seconds and press Retry.' },
          429
        );
      }
      if (err.name === 'AbortError') {
        return json({ error: 'timeout', message: 'The solve took too long. Try again.' }, 504);
      }
      console.error('[solve] openai error:', err);
      return json(
        { error: 'upstream_error', message: err.message || 'Something went wrong while solving. Try again.' },
        status && status >= 400 && status < 600 ? status : 502
      );
    }
  }

  // Tier 2 — keyless: Windows OCR to read the photo, then a free AI text
  // relay to solve it. Works with zero configuration (printed text only).
  let ocrText = '';
  try {
    ocrText = await runOcr(dataUrl);
  } catch (err) {
    console.error('[solve] ocr failed:', err.message);
  }
  ocrText = String(ocrText || '').trim();

  if (ocrText.replace(/\s/g, '').length < 5) {
    return json(
      {
        error: 'unreadable',
        message:
          "We couldn't read this photo — it may be handwriting, a diagram, or too blurry. Try a clearer photo of printed text.",
      },
      422
    );
  }

  try {
    const content = await requestCompletion({
      url: POLLINATIONS_URL,
      model: KEYLESS_MODEL,
      messages: ocrMessages(ocrText),
    });
    const raw = parseModelJson(content);
    const result = raw ? normalizeResult(raw) : null;
    if (!result || (!result.problems.length && !result.explanation)) {
      return json(
        {
          error: 'ai_unavailable',
          message: 'The tutor is briefly unavailable — please press Retry in a few seconds.',
          ocrText,
        },
        503
      );
    }
    return json({ result });
  } catch (err) {
    console.error('[solve] keyless ai failed:', err);
    return json(
      {
        error: 'ai_unavailable',
        message: tutorUnavailableMessage(err),
        ocrText,
      },
      503
    );
  }
}
