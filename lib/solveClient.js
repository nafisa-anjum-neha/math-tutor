// Talks to /api/solve — one photo per request so progress, retries, and
// cancellation stay simple and reliable.

export async function solveImage({ dataUrl, apiKey, model, dryRun, signal }) {
  let response;
  try {
    response = await fetch('/api/solve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataUrl,
        ...(apiKey ? { apiKey } : {}),
        ...(model ? { model } : {}),
        ...(dryRun ? { dryRun: true } : {}),
      }),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    const wrapped = new Error('Network error — check your connection and try again.');
    wrapped.code = 'network';
    throw wrapped;
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // non-JSON response
  }

  if (!response.ok || !payload?.result) {
    const error = new Error(payload?.message || `Request failed (${response.status}).`);
    error.code = payload?.error || 'unknown';
    error.status = response.status;
    error.ocrText = payload?.ocrText || '';
    throw error;
  }

  return payload.result;
}

/** Ask the tutor a follow-up question about a photo/solution. */
export async function askTutor({ dataUrl, result, ocrText, messages, apiKey, model }) {
  let response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataUrl,
        messages,
        ...(result ? { result } : {}),
        ...(ocrText ? { ocrText } : {}),
        ...(apiKey ? { apiKey } : {}),
        ...(model ? { model } : {}),
      }),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    const wrapped = new Error('Network error — check your connection and try again.');
    wrapped.code = 'network';
    throw wrapped;
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // non-JSON response
  }

  if (!response.ok || !payload?.reply) {
    const error = new Error(payload?.message || `Request failed (${response.status}).`);
    error.code = payload?.error || 'unknown';
    throw error;
  }

  return payload.reply;
}
