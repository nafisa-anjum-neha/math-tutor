// Browser text-to-speech (Web Speech API) with a tiny pub/sub store so any
// component can show play/pause state for the currently speaking message.

import { useEffect, useState } from 'react';

const state = { status: 'idle', id: null, text: '' };
const listeners = new Set();
let utterance = null;
let keepAliveTimer = null;

function emit() {
  const snapshot = { ...state };
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch (e) {
      console.error(e);
    }
  });
}

function set(patch) {
  Object.assign(state, patch);
  emit();
}

function clearKeepAlive() {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

// Chrome stops long utterances after ~15 seconds; nudging resume() keeps them going.
function startKeepAlive() {
  clearKeepAlive();
  keepAliveTimer = setInterval(() => {
    if (state.status === 'playing') {
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    } else {
      clearKeepAlive();
    }
  }, 8000);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getSpeechState() {
  return { ...state };
}

export function isSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speak(id, text, { voice = null, rate = 1 } = {}) {
  if (!isSupported() || !text) return;
  window.speechSynthesis.cancel();
  clearKeepAlive();

  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.rate = rate;
  u.pitch = 1;
  u.volume = 1;

  const finish = () => {
    if (state.id !== id) return;
    clearKeepAlive();
    set({ status: 'idle', id: null, text: '' });
  };
  u.onend = finish;
  u.onerror = finish;

  utterance = u;
  set({ status: 'playing', id, text });
  window.speechSynthesis.speak(u);
  startKeepAlive();
}

export function pause() {
  if (!isSupported()) return;
  if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
    window.speechSynthesis.pause();
    if (state.status === 'playing') set({ status: 'paused' });
  }
}

export function resume() {
  if (!isSupported()) return;
  if (window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
    if (state.status === 'paused') set({ status: 'playing' });
  }
}

export function stop() {
  if (!isSupported()) return;
  window.speechSynthesis.cancel();
  clearKeepAlive();
  utterance = null;
  set({ status: 'idle', id: null, text: '' });
}

/** Load voices (Chrome loads them asynchronously). Returns a cleanup fn. */
export function watchVoices(callback) {
  if (!isSupported()) return () => {};
  const synth = window.speechSynthesis;
  const emitVoices = () => callback(synth.getVoices());
  emitVoices();
  synth.addEventListener('voiceschanged', emitVoices);
  // Some browsers only populate voices a tick later.
  const t1 = setTimeout(emitVoices, 300);
  const t2 = setTimeout(emitVoices, 1200);
  return () => {
    synth.removeEventListener('voiceschanged', emitVoices);
    clearTimeout(t1);
    clearTimeout(t2);
  };
}

/** Hook: live speech status for one card. */
export function useSpeech(id) {
  const [snap, setSnap] = useState(getSpeechState());

  useEffect(() => subscribe(setSnap), []);

  const isCurrent = snap.id === id;
  return {
    status: isCurrent ? snap.status : 'idle',
    supported: isSupported(),
    play: (text, opts) => speak(id, text, opts),
    pause,
    resume,
    stop,
  };
}
