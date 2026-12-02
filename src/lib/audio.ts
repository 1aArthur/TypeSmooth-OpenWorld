// Motor de áudio procedural via Web Audio API (sem dependências ou arquivos externos)

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function triggerTone(
  freq: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  muted: boolean,
  delaySec = 0,
  endFreq?: number
): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (typeof endFreq === 'number') {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.01);
  } catch {
    // Ignorar restrições de autoplay do navegador
  }
}

export function playKeyClick(muted: boolean, pitchBoost = 0): void {
  triggerTone(440 + Math.min(260, pitchBoost * 12), 0.045, 'triangle', 0.045, muted);
}

export function playErrorBuzz(muted: boolean): void {
  triggerTone(185, 0.09, 'sawtooth', 0.04, muted, 0, 130);
}

export function playKillChime(muted: boolean): void {
  triggerTone(587.33, 0.08, 'triangle', 0.055, muted, 0);
  triggerTone(880, 0.12, 'sine', 0.05, muted, 0.045);
}

export function playDewHarvest(muted: boolean): void {
  triggerTone(659.25, 0.09, 'sine', 0.05, muted, 0);
  triggerTone(987.77, 0.14, 'sine', 0.05, muted, 0.06);
}

export function playTowerShot(muted: boolean): void {
  triggerTone(390, 0.06, 'triangle', 0.03, muted, 0, 260);
}

export function playRpgCast(muted: boolean, isCrit: boolean): void {
  if (isCrit) {
    triggerTone(523.25, 0.09, 'triangle', 0.055, muted, 0);
    triggerTone(659.25, 0.09, 'triangle', 0.055, muted, 0.05);
    triggerTone(1046.5, 0.16, 'sine', 0.06, muted, 0.1);
  } else {
    triggerTone(440, 0.08, 'triangle', 0.05, muted, 0, 560);
  }
}

export function playVictoryFanfare(muted: boolean): void {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    triggerTone(n, idx === notes.length - 1 ? 0.28 : 0.11, 'triangle', 0.06, muted, idx * 0.085);
  });
}

export function playLevelUp(muted: boolean): void {
  triggerTone(587.33, 0.09, 'sine', 0.055, muted, 0);
  triggerTone(740, 0.09, 'sine', 0.055, muted, 0.065);
  triggerTone(1174.66, 0.2, 'triangle', 0.06, muted, 0.13);
}
