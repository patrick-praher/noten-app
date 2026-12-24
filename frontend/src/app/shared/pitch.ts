/**
 * Pitch detection for the tuner (#32): YIN (de Cheveigné & Kawahara 2002) with parabolic
 * interpolation of the dip, accurate to well under a cent for steady tones in the guitar range.
 */

export interface PitchOptions {
  sampleRate: number;
  minFrequency?: number;
  maxFrequency?: number;
  /** YIN threshold: lower is stricter (fewer octave errors, more "no pitch") */
  threshold?: number;
}

export interface Pitch {
  frequency: number;
  /** 0–1: how periodic the signal is */
  clarity: number;
}

/** The fundamental frequency of the samples, or null without a clear tone. */
export function detectPitch(samples: Float32Array, opts: PitchOptions): Pitch | null {
  const { sampleRate } = opts;
  const minTau = Math.max(2, Math.floor(sampleRate / (opts.maxFrequency ?? 1200)));
  const maxTau = Math.min(Math.floor(samples.length / 2), Math.ceil(sampleRate / (opts.minFrequency ?? 60)));
  if (maxTau <= minTau + 2) return null;
  const threshold = opts.threshold ?? 0.12;
  const window = samples.length - maxTau;

  // difference function and its cumulative mean normalised form
  const d = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < window; i++) {
      const delta = samples[i] - samples[i + tau];
      sum += delta * delta;
    }
    d[tau] = sum;
  }
  const cmnd = new Float32Array(maxTau + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += d[tau];
    cmnd[tau] = running === 0 ? 1 : (d[tau] * tau) / running;
  }

  // the first dip below the threshold (its local minimum), else none
  let tau = -1;
  for (let t = minTau; t < maxTau; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 < maxTau && cmnd[t + 1] < cmnd[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;

  // parabola through the dip and its neighbours: the period between samples
  const a = cmnd[tau - 1];
  const b = cmnd[tau];
  const c = cmnd[tau + 1];
  const denominator = a - 2 * b + c;
  const shift = denominator === 0 ? 0 : (a - c) / (2 * denominator);
  const period = tau + Math.max(-1, Math.min(1, shift));
  return { frequency: sampleRate / period, clarity: Math.max(0, Math.min(1, 1 - b)) };
}

/** Root mean square level of the samples (0 = silence). */
export function level(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export interface Note {
  midi: number;
  name: string;
  octave: number;
  /** how far the frequency is from the note, −50…+50 */
  cents: number;
}

export function midiOf(frequency: number, a4 = 440): number {
  return 69 + 12 * Math.log2(frequency / a4);
}

export function frequencyOf(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

export function noteName(midi: number): string {
  return NAMES[((midi % 12) + 12) % 12];
}

/** The nearest note to a frequency. */
export function nearestNote(frequency: number, a4 = 440): Note {
  const exact = midiOf(frequency, a4);
  const midi = Math.round(exact);
  return { midi, name: noteName(midi), octave: Math.floor(midi / 12) - 1, cents: (exact - midi) * 100 };
}

/** The string (index) whose open note is nearest, and how far off it is in cents. */
export function nearestString(frequency: number, strings: readonly number[], a4 = 440): { index: number; cents: number } | null {
  if (!strings.length) return null;
  const exact = midiOf(frequency, a4);
  let index = 0;
  strings.forEach((m, i) => {
    if (Math.abs(exact - m) < Math.abs(exact - strings[index])) index = i;
  });
  return { index, cents: (exact - strings[index]) * 100 };
}

/** Median of the last readings: steadies the needle without lagging much. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
