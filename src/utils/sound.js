let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function vibrate(pattern = 35) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    // ignore
  }
}

function beep(freq, duration = 0.12, type = 'sine', gainVal = 0.14, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration);
  } catch {
    // ignore
  }
}

export const sfx = {
  tap() {
    beep(520, 0.06, 'triangle', 0.1);
    vibrate(15);
  },
  go() {
    beep(880, 0.16, 'sine', 0.22);
    vibrate(60);
  },
  danger() {
    beep(180, 0.28, 'sawtooth', 0.2);
    beep(130, 0.35, 'sawtooth', 0.2, 0.14);
    vibrate([120, 60, 180]);
  },
  win() {
    beep(523, 0.12, 'triangle', 0.15, 0);
    beep(659, 0.12, 'triangle', 0.15, 0.1);
    beep(784, 0.22, 'triangle', 0.18, 0.2);
    vibrate([30, 40, 60]);
  },
};
