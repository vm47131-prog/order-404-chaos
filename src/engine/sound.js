// Pure-browser Web Audio API arcade SFX synthesizer - NO external assets or packages

const MUTE_STORAGE_KEY = 'order404_muted';

let audioCtx = null;
let mutedState = loadInitialMuted();

function loadInitialMuted() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

export function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    try {
      ctx.resume().catch(() => {});
    } catch {
      // Ignore audio resume errors
    }
  }
}

export function isMuted() {
  return mutedState;
}

export function setMuted(value) {
  mutedState = Boolean(value);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, mutedState ? 'true' : 'false');
    } catch {
      // Ignore localStorage errors
    }
  }
  return mutedState;
}

export function toggleMute() {
  unlockAudio();
  return setMuted(!mutedState);
}

function playTone(ctx, { freq, endFreq = null, duration = 0.09, delay = 0, type = 'triangle', gain = 0.08 }) {
  const startTime = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
  }

  amp.gain.setValueAtTime(0.0001, startTime);
  amp.gain.linearRampToValueAtTime(gain, startTime + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.01);
}

export function playSfx(name) {
  if (mutedState) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    try {
      ctx.resume().catch(() => {});
    } catch {
      return;
    }
  }

  try {
    switch (name) {
      case 'dispatch':
        playTone(ctx, { freq: 420, endFreq: 760, duration: 0.08, type: 'triangle', gain: 0.07 });
        break;
      case 'reroute':
        playTone(ctx, { freq: 520, duration: 0.05, type: 'sine', gain: 0.06 });
        playTone(ctx, { freq: 680, duration: 0.06, delay: 0.055, type: 'sine', gain: 0.06 });
        break;
      case 'drop':
        playTone(ctx, { freq: 240, endFreq: 110, duration: 0.12, type: 'triangle', gain: 0.08 });
        break;
      case 'deliver':
        playTone(ctx, { freq: 587, duration: 0.08, type: 'triangle', gain: 0.07 });
        playTone(ctx, { freq: 880, duration: 0.12, delay: 0.075, type: 'triangle', gain: 0.08 });
        break;
      case 'stockout':
        playTone(ctx, { freq: 190, duration: 0.07, type: 'sawtooth', gain: 0.045 });
        playTone(ctx, { freq: 165, duration: 0.09, delay: 0.09, type: 'sawtooth', gain: 0.045 });
        break;
      case 'expire':
        playTone(ctx, { freq: 220, endFreq: 150, duration: 0.14, type: 'square', gain: 0.045 });
        break;
      case 'domino':
        playTone(ctx, { freq: 150, endFreq: 65, duration: 0.18, type: 'sawtooth', gain: 0.075 });
        break;
      case 'waveClear':
        playTone(ctx, { freq: 523, duration: 0.1, type: 'triangle', gain: 0.08 });
        playTone(ctx, { freq: 659, duration: 0.1, delay: 0.09, type: 'triangle', gain: 0.08 });
        playTone(ctx, { freq: 784, duration: 0.22, delay: 0.18, type: 'triangle', gain: 0.09 });
        break;
      case 'gameOver':
        playTone(ctx, { freq: 392, duration: 0.14, type: 'sawtooth', gain: 0.06 });
        playTone(ctx, { freq: 311, duration: 0.14, delay: 0.14, type: 'sawtooth', gain: 0.06 });
        playTone(ctx, { freq: 233, duration: 0.26, delay: 0.28, type: 'sawtooth', gain: 0.06 });
        break;
      default:
        break;
    }
  } catch {
    // Never crash on Web Audio errors
  }
}
