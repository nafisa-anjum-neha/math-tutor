'use client';

import { useState } from 'react';
import { useSpeech, speak } from '../../lib/speech';
import { askTutor } from '../../lib/solveClient';

function StatusSkeleton() {
  return (
    <div className="solving-state" role="status">
      <span className="spinner" aria-hidden />
      <div>
        <p className="solving-title">Reading &amp; solving…</p>
        <p className="solving-sub">Checking the problem, working the steps, writing your explanation.</p>
      </div>
    </div>
  );
}

export default function SolutionCard({
  image,
  result,
  index,
  onRetry,
  voice,
  rate,
  disabled,
  apiKey,
  model,
}) {
  const [zoomed, setZoomed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMsgs, setChatMsgs] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const speech = useSpeech(image.id);

  const status = result?.status || 'pending';
  const data = result?.data;

  const play = () => speech.play(data.explanation, { voice, rate });

  const copyExplanation = async () => {
    try {
      await navigator.clipboard.writeText(data.explanation);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const sendChat = async () => {
    const question = chatInput.trim();
    if (!question || chatBusy) return;
    const next = [...chatMsgs, { role: 'user', content: question }];
    setChatMsgs(next);
    setChatInput('');
    setChatBusy(true);
    try {
      const reply = await askTutor({
        dataUrl: image.dataUrl,
        result: status === 'done' ? data : null,
        ocrText: result?.ocrText || '',
        messages: next,
        apiKey,
        model,
      });
      setChatMsgs((m) => [...m, { role: 'assistant', content: reply }]);
    } catch (err) {
      setChatMsgs((m) => [...m, { role: 'assistant', content: err.message, error: true }]);
    } finally {
      setChatBusy(false);
    }
  };

  const askButton = (
    <button type="button" className="btn btn-ghost ask-btn" onClick={() => setChatOpen((v) => !v)}>
      💬 {chatOpen ? 'Close tutor chat' : 'Ask the tutor — explain more'}
    </button>
  );

  const chatPanel = chatOpen && (
    <div className="chat-panel">
      <div className="chat-msgs">
        {chatMsgs.length === 0 && (
          <p className="chat-empty">
            {status === 'done'
              ? 'Stuck on a step? Ask anything — “why did we subtract 7?”, “give me a similar example”, “explain step 2 slower”…'
              : "Describe your problem or ask a question — the tutor will help even if the photo couldn't be read."}
          </p>
        )}
        {chatMsgs.map((m, i) => (
          <div
            key={i}
            className={`chat-bubble ${m.role === 'user' ? 'user' : 'tutor'}${m.error ? ' error' : ''}`}
          >
            {m.role === 'assistant' && !m.error && (
              <button
                type="button"
                className="bubble-play"
                title="Read this reply aloud"
                onClick={() => speak(`chat-${image.id}-${i}`, m.content, { voice, rate })}
              >
                ▶
              </button>
            )}
            <span>{m.content}</span>
          </div>
        ))}
        {chatBusy && (
          <div className="chat-bubble tutor typing" aria-live="polite">
            <span className="spinner" aria-hidden />
            <span>The tutor is thinking…</span>
          </div>
        )}
      </div>
      <div className="chat-input-row">
        <input
          type="text"
          value={chatInput}
          placeholder={
            status === 'done'
              ? 'Ask a follow-up question…'
              : 'Describe the problem or ask a question…'
          }
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') sendChat();
          }}
          maxLength={2000}
        />
        <button
          type="button"
          className="btn btn-primary btn-small"
          disabled={chatBusy || !chatInput.trim()}
          onClick={sendChat}
        >
          {chatBusy ? '…' : 'Send'}
        </button>
      </div>
    </div>
  );

  const header = (
    <div className="card-head">
      <button
        type="button"
        className="card-thumb"
        onClick={() => setZoomed(true)}
        aria-label="View photo full size"
      >
        <img src={image.dataUrl} alt={image.name} loading="lazy" />
      </button>
      <div className="card-head-text">
        <span className="card-number">Photo {index + 1}</span>
        {status === 'done' && data?.subject && <span className="chip">{data.subject}</span>}
        {status === 'done' && data?.simulated && <span className="chip chip-warn">Sample · dry run</span>}
        {status === 'error' && <span className="chip chip-error">Failed</span>}
        {status === 'skipped' && <span className="chip chip-warn">Not solved</span>}
        {(status === 'pending' || status === 'solving') && <span className="chip chip-muted">In progress</span>}
      </div>
    </div>
  );

  return (
    <article className={`card${status === 'done' ? ' card-done' : ''}`}>
      {header}

      {status === 'pending' && (
        <div className="pending-state">
          <span className="spinner" aria-hidden />
          <span>Waiting in queue…</span>
        </div>
      )}

      {status === 'solving' && <StatusSkeleton />}

      {(status === 'error' || status === 'skipped') && (
        <>
          <div className="error-state">
            <p className="error-title">
              {status === 'skipped' ? 'Stopped before this photo' : "Couldn't solve this one"}
            </p>
            <p className="error-msg">
              {status === 'skipped' ? 'Solving was stopped — press Retry to solve this photo.' : result.error}
            </p>
            {!disabled && (
              <button type="button" className="btn btn-ghost" onClick={() => onRetry(image)}>
                Retry
              </button>
            )}
          </div>
          {askButton}
          {chatPanel}
        </>
      )}

      {status === 'done' && data && (
        <div className="card-body">
          {data.problems.length === 0 && <p className="no-problem">{data.explanation}</p>}

          {data.problems.map((p, pi) => (
            <div className="problem-block" key={pi}>
              <p className="problem-text">
                <span className="problem-label">Problem{data.problems.length > 1 ? ` ${pi + 1}` : ''}</span>
                {p.problem}
              </p>

              {p.steps.length > 0 && (
                <ol className="steps">
                  {p.steps.map((s, si) => (
                    <li key={si}>
                      <span className="step-title">{s.title || `Step ${si + 1}`}</span>
                      <span className="step-detail">{s.detail}</span>
                    </li>
                  ))}
                </ol>
              )}

              {p.finalAnswer && (
                <div className="answer">
                  <span className="answer-label">Answer</span>
                  <span className="answer-value">{p.finalAnswer}</span>
                </div>
              )}
            </div>
          ))}

          {data.explanation && (
            <div className="voice-box">
              <div className="voice-box-head">
                <span className="voice-box-title">🔊 Voice explanation</span>
                <div className="voice-actions">
                  {speech.status === 'playing' ? (
                    <button type="button" className="btn btn-small" onClick={speech.pause}>
                      ⏸ Pause
                    </button>
                  ) : speech.status === 'paused' ? (
                    <button type="button" className="btn btn-small" onClick={speech.resume}>
                      ▶ Resume
                    </button>
                  ) : (
                    <button type="button" className="btn btn-small btn-primary" onClick={play}>
                      ▶ Play explanation
                    </button>
                  )}
                  {speech.status !== 'idle' && (
                    <button type="button" className="btn btn-small btn-ghost" onClick={speech.stop}>
                      ■ Stop
                    </button>
                  )}
                  <button type="button" className="btn btn-small btn-ghost" onClick={copyExplanation}>
                    {copied ? '✓ Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <p className={`voice-text${speech.status !== 'idle' ? ' speaking' : ''}`}>
                {speech.status === 'playing' ? 'Speaking… ' : speech.status === 'paused' ? 'Paused — ' : ''}
                {data.explanation}
              </p>
              {!speech.supported && (
                <p className="voice-warn">
                  Your browser doesn&apos;t support speech — the text above is still here to read.
                </p>
              )}
            </div>
          )}

          {askButton}
          {chatPanel}
        </div>
      )}

      {zoomed && (
        <div className="zoom-overlay" onClick={() => setZoomed(false)} role="dialog" aria-label="Photo preview">
          <img src={image.dataUrl} alt={image.name} />
          <span className="zoom-hint">Click anywhere to close</span>
        </div>
      )}
    </article>
  );
}
