'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Uploader, { MAX_IMAGES } from './components/Uploader';
import SolutionCard from './components/SolutionCard';
import { fileToCompressedDataUrl } from '../lib/compressImage';
import { solveImage } from '../lib/solveClient';
import { speak, stop as stopSpeech, subscribe, watchVoices } from '../lib/speech';

const CONCURRENCY = 3; // photos solved in parallel
const SETTINGS_KEY = 'mathmate-settings';

const MODELS = [
  { value: 'gpt-4o-mini', label: 'gpt-4o-mini — fast & affordable (recommended)' },
  { value: 'gpt-4.1-mini', label: 'gpt-4.1-mini — smart & efficient' },
  { value: 'gpt-4o', label: 'gpt-4o — most capable' },
];

const DEFAULT_SETTINGS = {
  apiKey: '',
  model: 'gpt-4o-mini',
  voiceURI: '',
  rate: 1,
  autoplay: false,
  dryRun: null, // null = auto: dry-run until an API key exists
};

let idCounter = 0;
const nextId = () => `img-${Date.now()}-${(idCounter++).toString(36)}`;

export default function Home() {
  const [images, setImages] = useState([]);
  const [results, setResults] = useState({});
  const [phase, setPhase] = useState('idle'); // idle | solving | done
  const [notice, setNotice] = useState('');
  const [hasEnvKey, setHasEnvKey] = useState(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [voices, setVoices] = useState([]);
  const [showSettings, setShowSettings] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, errors: 0 });

  const abortRef = useRef(null);
  const imagesRef = useRef(images);
  const resultsRef = useRef(results);
  const settingsRef = useRef(settings);
  const voicesRef = useRef(voices);
  const queueRef = useRef(null);
  const speakNextRef = useRef(null);
  const prevSpeechStatusRef = useRef('idle');

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);
  useEffect(() => {
    resultsRef.current = results;
  }, [results]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    voicesRef.current = voices;
  }, [voices]);

  // Load saved settings + check whether the server has an API key configured.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SETTINGS_KEY) || 'null');
      if (saved) setSettings({ ...DEFAULT_SETTINGS, ...saved });
    } catch {
      // ignore broken storage
    }
    fetch('/api/solve')
      .then((r) => r.json())
      .then((d) => setHasEnvKey(Boolean(d?.hasKey)))
      .catch(() => setHasEnvKey(false));
    return watchVoices(setVoices);
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // storage may be unavailable
    }
  }, [settings]);

  const voiceOpts = () => ({
    voice: voicesRef.current.find((v) => v.voiceURI === settingsRef.current.voiceURI) || null,
    rate: settingsRef.current.rate,
  });

  // "Play all" queue: advance when the current message finishes.
  useEffect(
    () =>
      subscribe((s) => {
        const prev = prevSpeechStatusRef.current;
        prevSpeechStatusRef.current = s.status;
        if (s.status === 'playing' && !String(s.id || '').startsWith('q-')) {
          queueRef.current = null; // playback started outside the queue
        }
        if (prev === 'playing' && s.status === 'idle' && queueRef.current) {
          speakNextRef.current?.();
        }
      }),
    []
  );

  const speakNext = useCallback(() => {
    const queue = queueRef.current;
    if (!queue || queue.length === 0) {
      queueRef.current = null;
      return;
    }
    const id = queue.shift();
    const data = resultsRef.current[id]?.data;
    if (!data?.explanation) {
      speakNextRef.current?.();
      return;
    }
    speak(`q-${id}`, data.explanation, voiceOpts());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    speakNextRef.current = speakNext;
  });

  const hasKey = hasEnvKey === true || Boolean(settings.apiKey.trim());
  const dryRun = settings.dryRun ?? !hasKey; // auto: simulate solutions until a key exists
  const canSolve = hasKey || dryRun;
  const solving = phase === 'solving';
  const solvedCount = images.filter((i) => results[i.id]?.status === 'done').length;
  const issueCount = images.filter((i) => {
    const s = results[i.id]?.status;
    return s === 'error' || s === 'skipped';
  }).length;
  const unsolvedCount = images.filter((i) => {
    const s = results[i.id]?.status;
    return !s || s === 'error' || s === 'skipped' || s === 'pending';
  }).length;

  const setSetting = (patch) => setSettings((s) => ({ ...s, ...patch }));

  const addFiles = useCallback(
    async (files) => {
      if (phase === 'solving') return;
      const room = MAX_IMAGES - images.length;
      if (room <= 0) {
        setNotice(`Limit reached: ${MAX_IMAGES} photos per session. Start a new session to continue.`);
        return;
      }
      const accepted = files.slice(0, room);
      if (files.length > room) {
        setNotice(`Only ${room} more photo${room === 1 ? '' : 's'} fit in this session — extra files were skipped.`);
      }

      const added = [];
      for (const file of accepted) {
        try {
          const dataUrl = await fileToCompressedDataUrl(file);
          added.push({ id: nextId(), name: file.name, dataUrl });
        } catch (err) {
          setNotice(err.message);
        }
      }
      if (added.length) setImages((prev) => [...prev, ...added]);
    },
    [phase, images.length]
  );

  const removeImage = (id) => {
    setImages((prev) => prev.filter((i) => i.id !== id));
    setResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const clearAll = () => {
    stopSpeech();
    queueRef.current = null;
    setImages([]);
    setResults({});
    setPhase('idle');
    setProgress({ done: 0, total: 0, errors: 0 });
    setNotice('');
  };

  const startSolve = async () => {
    if (solving || !images.length || !canSolve) return;

    const todo = imagesRef.current.filter((img) => {
      const s = resultsRef.current[img.id]?.status;
      return !s || s === 'pending' || s === 'error' || s === 'skipped';
    });
    if (!todo.length) {
      setNotice('Everything here is already solved — add new photos or use Retry on a card.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('solving');
    setNotice('');
    setProgress({ done: 0, total: todo.length, errors: 0 });
    setResults((prev) => {
      const next = { ...prev };
      todo.forEach((img) => {
        next[img.id] = { status: 'pending' };
      });
      return next;
    });

    let cursor = 0;
    let errors = 0;

    const worker = async () => {
      while (!controller.signal.aborted) {
        const i = cursor++;
        if (i >= todo.length) return;
        const img = todo[i];

        setResults((prev) => ({ ...prev, [img.id]: { status: 'solving' } }));
        try {
          const data = await solveImage({
            dataUrl: img.dataUrl,
            apiKey: settingsRef.current.apiKey.trim() || undefined,
            model: settingsRef.current.model,
            dryRun,
            signal: controller.signal,
          });
          setResults((prev) => ({ ...prev, [img.id]: { status: 'done', data } }));
          setProgress((p) => ({ ...p, done: p.done + 1 }));
          if (settingsRef.current.autoplay && data.explanation) {
            speak(img.id, data.explanation, voiceOpts());
          }
        } catch (err) {
          if (err.name === 'AbortError') return;
          errors += 1;
          setResults((prev) => ({
            ...prev,
            [img.id]: { status: 'error', error: err.message, ocrText: err.ocrText || '' },
          }));
          setProgress((p) => ({ ...p, done: p.done + 1, errors }));
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));

    if (controller.signal.aborted) {
      setResults((prev) => {
        const next = { ...prev };
        todo.forEach((img) => {
          const s = next[img.id]?.status;
          if (s === 'pending' || s === 'solving') next[img.id] = { status: 'skipped' };
        });
        return next;
      });
      setNotice('Solving stopped. Press “Solve again” to pick up where you left off.');
    } else if (errors > 0) {
      setNotice(
        `${errors} photo${errors > 1 ? 's' : ''} couldn’t be solved this round — check the message on those cards, then press Retry.`
      );
    }
    setPhase('done');
  };

  const stopSolving = () => abortRef.current?.abort();

  const retrySingle = async (img) => {
    setResults((prev) => ({ ...prev, [img.id]: { status: 'solving' } }));
    try {
      const data = await solveImage({
        dataUrl: img.dataUrl,
        apiKey: settingsRef.current.apiKey.trim() || undefined,
        model: settingsRef.current.model,
        dryRun,
      });
      setResults((prev) => ({ ...prev, [img.id]: { status: 'done', data } }));
      if (settingsRef.current.autoplay && data.explanation) {
        speak(img.id, data.explanation, voiceOpts());
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      setResults((prev) => ({
        ...prev,
        [img.id]: { status: 'error', error: err.message, ocrText: err.ocrText || '' },
      }));
    }
  };

  const playAll = () => {
    const list = imagesRef.current
      .filter((img) => resultsRef.current[img.id]?.data?.explanation)
      .map((img) => img.id);
    if (!list.length) return;
    queueRef.current = list;
    speakNext();
  };

  const stopAll = () => {
    queueRef.current = null;
    stopSpeech();
  };

  const sortedVoices = [...voices].sort((a, b) => {
    const aEn = a.lang?.startsWith('en') ? 0 : 1;
    const bEn = b.lang?.startsWith('en') ? 0 : 1;
    return aEn - bEn || a.name.localeCompare(b.name);
  });

  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="logo">
          <span className="logo-mark" aria-hidden>
            ∑
          </span>
          <span>
            Math<strong>Mate</strong>
          </span>
        </div>
      </header>

      <section className="hero">
        <h1>
          Snap any math or engineering problem.
          <br />
          <span className="gradient-text">Get answers — spoken out loud.</span>
        </h1>
        <p className="hero-sub">
          Upload up to {MAX_IMAGES} photos of any problem — algebra or circuits, calculus or mechanics.
          MathMate solves every one step by step, then reads the explanation to you like a personal tutor.
        </p>
        <div className="feature-row">
          <div className="feature">
            <span aria-hidden>📸</span>
            <div>
              <strong>Up to {MAX_IMAGES} photos</strong>
              <p>Handwritten or printed, one session</p>
            </div>
          </div>
          <div className="feature">
            <span aria-hidden>🧮</span>
            <div>
              <strong>Step-by-step solutions</strong>
              <p>Every step shown, answer highlighted</p>
            </div>
          </div>
          <div className="feature">
            <span aria-hidden>🔊</span>
            <div>
              <strong>Voice explanations</strong>
              <p>Press play — hear it explained aloud</p>
            </div>
          </div>
          <div className="feature">
            <span aria-hidden>💬</span>
            <div>
              <strong>Ask follow-ups</strong>
              <p>Confused? Chat with your tutor</p>
            </div>
          </div>
        </div>
      </section>

      <main className="main">
        <section className="panel">
          <Uploader
            images={images}
            onAdd={addFiles}
            onRemove={removeImage}
            onClear={clearAll}
            disabled={solving}
            compact={phase !== 'idle'}
            notice={notice}
            onDismissNotice={() => setNotice('')}
          />
        </section>

        <section className="toolbar">
          <div className="toolbar-left">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setShowSettings((v) => !v)}
              aria-expanded={showSettings}
            >
              ⚙ Settings
            </button>
            {images.length > 0 && phase !== 'idle' && (
              <div className="stat-row">
                <span className="chip chip-ok">✓ {solvedCount} solved</span>
                {issueCount > 0 && <span className="chip chip-error">! {issueCount} need attention</span>}
              </div>
            )}
          </div>

          <div className="toolbar-right">
            {phase === 'idle' && (
              <button
                type="button"
                className="btn btn-primary btn-big"
                disabled={!images.length || !canSolve || solving}
                onClick={startSolve}
              >
                {images.length
                  ? `Solve ${images.length} photo${images.length === 1 ? '' : 's'}${dryRun && !hasKey ? ' · dry run' : ''}`
                  : 'Add photos to begin'}
              </button>
            )}

            {solving && (
              <>
                <div className="progress" aria-label="Solving progress">
                  <div className="progress-fill" style={{ width: `${percent}%` }} />
                  <span className="progress-label">
                    {progress.done}/{progress.total} · {percent}%
                  </span>
                </div>
                <button type="button" className="btn btn-ghost" onClick={stopSolving}>
                  ■ Stop
                </button>
              </>
            )}

            {phase === 'done' && !solving && (
              <>
                {unsolvedCount > 0 && (
                  <button type="button" className="btn btn-primary" disabled={!canSolve} onClick={startSolve}>
                    {solvedCount > 0
                      ? `Solve ${unsolvedCount} remaining`
                      : `Solve again (${unsolvedCount})`}
                  </button>
                )}
                {solvedCount > 0 && (
                  <button type="button" className="btn btn-primary" onClick={playAll}>
                    ▶ Play all explanations
                  </button>
                )}
                {solvedCount > 0 && (
                  <button type="button" className="btn btn-ghost" onClick={stopAll}>
                    ■ Stop voice
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={clearAll}>
                  New session
                </button>
              </>
            )}
          </div>
        </section>

        {showSettings && (
          <section className="panel settings">
            <div className="settings-grid">
              <label className="field">
                <span>OpenAI API key <em>(optional if set in .env.local)</em></span>
                <input
                  type="password"
                  value={settings.apiKey}
                  placeholder={hasEnvKey ? 'Server key in use — paste a key to override' : 'sk-...'}
                  onChange={(e) => setSetting({ apiKey: e.target.value })}
                  autoComplete="off"
                  spellCheck={false}
                />
                <small>Kept in this browser&apos;s session storage only — never saved server-side.</small>
              </label>

              <label className="field">
                <span>Model</span>
                <select value={settings.model} onChange={(e) => setSetting({ model: e.target.value })}>
                  {MODELS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Voice</span>
                <select value={settings.voiceURI} onChange={(e) => setSetting({ voiceURI: e.target.value })}>
                  <option value="">System default</option>
                  {sortedVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Speaking speed — {settings.rate.toFixed(2)}×</span>
                <input
                  type="range"
                  min="0.6"
                  max="1.6"
                  step="0.05"
                  value={settings.rate}
                  onChange={(e) => setSetting({ rate: Number(e.target.value) })}
                />
              </label>

              <label className="check-field">
                <input
                  type="checkbox"
                  checked={settings.autoplay}
                  onChange={(e) => setSetting({ autoplay: e.target.checked })}
                />
                <span>Automatically read each explanation as soon as it&apos;s ready</span>
              </label>

              <label className="check-field">
                <input
                  type="checkbox"
                  checked={Boolean(dryRun)}
                  onChange={(e) => setSetting({ dryRun: e.target.checked })}
                />
                <span>
                  Dry-run mode — return a labeled sample solution without an API key (great for testing)
                </span>
              </label>
            </div>
          </section>
        )}

        {phase !== 'idle' && images.length > 0 && (
          <section className="results">
            <h2 className="results-title">
              Your solutions <span className="results-count">({images.length})</span>
            </h2>
            <div className="results-grid">
              {images.map((img, i) => (
                <SolutionCard
                  key={img.id}
                  image={img}
                  index={i}
                  result={results[img.id]}
                  onRetry={retrySingle}
                  voice={voices.find((v) => v.voiceURI === settings.voiceURI) || null}
                  rate={settings.rate}
                  disabled={solving}
                  apiKey={settings.apiKey.trim()}
                  model={settings.model}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="footer">
        <p>
          MathMate · Photos are processed one at a time and are never stored on a server. Explanations are
          read by your browser&apos;s own voice engine.
        </p>
      </footer>
    </div>
  );
}
