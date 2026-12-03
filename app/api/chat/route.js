import { NextResponse } from 'next/server';
import {
  OPENAI_URL,
  POLLINATIONS_URL,
  DEFAULT_MODEL,
  KEYLESS_MODEL,
  CHAT_SYSTEM_PROMPT,
  requestCompletion,
  stripFences,
  tutorUnavailableMessage,
} from '@/lib/ai';

export const runtime = 'nodejs';
export const maxDuration = 120;

const DATA_URL_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;

function json(body, status = 200) {
  return NextResponse.json(body, { status });
}

/** Build a text summary of whatever context we have for this photo. */
function buildContext({ result, ocrText }) {
  if (result?.problems?.length) {
    const lines = [`Subject: ${result.subject}`];
    result.problems.forEach((p) => {
      lines.push(`Problem: ${p.problem}`);
      p.steps.forEach((s, i) => lines.push(`  Step ${i + 1} — ${s.title}: ${s.detail}`));
      lines.push(`  Final answer: ${p.finalAnswer}`);
    });
    if (result.explanation) lines.push(`Explanation already read to the student: ${result.explanation}`);
    return `Here is the worked solution for the student's photo:\n${lines.join('\n')}`;
  }
  if (result?.explanation) {
    return `Explanation already read to the student:\n${result.explanation}`;
  }
  if (ocrText) {
    return `Text extracted from the student's photo:\n"""\n${ocrText}\n"""\nNo solution was produced yet — help them directly.`;
  }
  return 'No solution is available yet. The student will describe what they need help with.';
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_request', message: 'Invalid JSON body.' }, 400);
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  if (rawMessages.length < 1 || rawMessages.length > 24) {
    return json({ error: 'bad_request', message: 'Invalid conversation.' }, 400);
  }

  const messages = [];
  for (const m of rawMessages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) {
      return json({ error: 'bad_request', message: 'Invalid conversation.' }, 400);
    }
    const content = typeof m.content === 'string' ? m.content.trim().slice(0, 4000) : '';
    if (!content) {
      return json({ error: 'bad_request', message: 'Empty message.' }, 400);
    }
    messages.push({ role: m.role, content });
  }

  const apiKey =
    typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : process.env.OPENAI_API_KEY;
  const model =
    typeof body.model === 'string' && body.model.trim() ? body.model.trim() : DEFAULT_MODEL;
  const dataUrl = typeof body.dataUrl === 'string' && DATA_URL_RE.test(body.dataUrl) ? body.dataUrl : null;
  const result = body.result && typeof body.result === 'object' ? body.result : null;
  const ocrText = typeof body.ocrText === 'string' ? body.ocrText.slice(0, 8000) : '';

  const contextText = `CONTEXT:\n${buildContext({ result, ocrText })}\n\nThe student's questions will follow.`;

  // With a key, include the original photo too so the tutor can see it.
  const contextMessage =
    apiKey && dataUrl
      ? {
          role: 'user',
          content: [
            { type: 'text', text: contextText },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        }
      : { role: 'user', content: contextText };

  const wireMessages = [
    { role: 'system', content: CHAT_SYSTEM_PROMPT },
    contextMessage,
    { role: 'assistant', content: 'Got it — I have the context. I am ready to help.' },
    ...messages,
  ];

  try {
    const content = await requestCompletion({
      url: apiKey ? OPENAI_URL : POLLINATIONS_URL,
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      model: apiKey ? model : KEYLESS_MODEL,
      messages: wireMessages,
    });
    const reply = stripFences(content);
    if (!reply) {
      return json({ error: 'ai_unavailable', message: 'The tutor did not reply — please try again.' }, 503);
    }
    return json({ reply });
  } catch (err) {
    console.error('[chat] error:', err);
    return json(
      { error: 'ai_unavailable', message: tutorUnavailableMessage(err) },
      503
    );
  }
}
