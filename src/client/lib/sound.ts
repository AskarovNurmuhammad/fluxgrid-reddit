let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) {
      audioCtx = new Ctor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // Ignore audio errors in restricted sandboxes
  }
}

export function playRotateClick(muted: boolean): void {
  if (muted) return;
  playTone(320, 0.045, 'triangle', 0.08);
}

export function playNodeLit(muted: boolean, litCount: number): void {
  if (muted) return;
  const notes = [523.25, 659.25, 783.99];
  const freq = notes[Math.max(0, Math.min(2, litCount - 1))] ?? 523.25;
  playTone(freq, 0.14, 'sine', 0.09, 0.02);
}

export function playCircuitSolved(muted: boolean, onPar: boolean): void {
  if (muted) return;
  const chord = onPar ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
  chord.forEach((freq, idx) => {
    playTone(freq, 0.28, 'sine', 0.1, idx * 0.065);
  });
}

export function playHintPing(muted: boolean): void {
  if (muted) return;
  playTone(880, 0.12, 'sine', 0.06);
}
