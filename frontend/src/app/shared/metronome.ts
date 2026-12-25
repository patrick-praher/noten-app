/**
 * Metronome (#30): clicks are scheduled ahead on the AudioContext clock, so the timing stays
 * exact even when the page is busy rendering; a timer only tops up the queue.
 */
import { DestroyRef, inject, Injectable, signal } from '@angular/core';

export const MIN_TEMPO = 30;
export const MAX_TEMPO = 300;
export const DEFAULT_TEMPO = 100;

const LOOKAHEAD_S = 0.12;
const TICK_MS = 25;
const TAP_RESET_MS = 2000;

export interface Meter {
  beats: number;
  /** beats that get an accent: always the first, in 6/8, 9/8, 12/8 every third */
  accents: Set<number>;
}

export function clampTempo(bpm: number): number {
  return Math.round(Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, bpm)));
}

/** Beats per bar from a time signature like "3/4" or "6/8"; 4/4 when empty or unreadable. */
export function meterOf(timeSignature: string | undefined | null): Meter {
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(timeSignature?.trim() ?? '');
  const beats = m ? Math.max(1, Math.min(16, Number(m[1]))) : 4;
  const compound = !!m && Number(m[2]) === 8 && beats > 3 && beats % 3 === 0;
  const accents = new Set([0]);
  if (compound) for (let b = 3; b < beats; b += 3) accents.add(b);
  return { beats, accents };
}

/** Tempo from tap times (ms): the mean of the last intervals, null until two taps. */
export function tapTempo(taps: number[]): number | null {
  const recent = taps.slice(-5);
  if (recent.length < 2) return null;
  const mean = (recent[recent.length - 1] - recent[0]) / (recent.length - 1);
  return mean > 0 ? clampTempo(60000 / mean) : null;
}

/**
 * Provided by a viewer, so it keeps running while its toolbar hides and stops when the
 * viewer closes.
 */
@Injectable()
export class Metronome {
  readonly tempo = signal(DEFAULT_TEMPO);
  readonly meter = signal<Meter>(meterOf('4/4'));
  readonly running = signal(false);
  /** beat in the bar that is sounding now, -1 when stopped */
  readonly beat = signal(-1);
  /** counts the beats shown, to restart a flash animation on each one */
  readonly count = signal(0);

  private audio?: AudioContext;
  private timer?: ReturnType<typeof setInterval>;
  private nextTime = 0;
  private nextBeat = 0;
  private visuals: ReturnType<typeof setTimeout>[] = [];
  private taps: number[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      void this.audio?.close().catch(() => undefined);
    });
  }

  setTempo(bpm: number): void {
    this.tempo.set(clampTempo(bpm));
  }

  setMeter(timeSignature: string | undefined | null): void {
    this.meter.set(meterOf(timeSignature));
  }

  /** Tempo and time signature of the piece that is opened; a running metronome goes on. */
  usePiece(piece: { tempo?: number; timeSignature?: string }): void {
    this.setTempo(piece.tempo ?? DEFAULT_TEMPO);
    this.setMeter(piece.timeSignature);
  }

  /** Records a tap; from the second tap on the tempo follows the taps. */
  tap(now = performance.now()): void {
    if (this.taps.length && now - this.taps[this.taps.length - 1] > TAP_RESET_MS) this.taps = [];
    this.taps.push(now);
    const bpm = tapTempo(this.taps);
    if (bpm) this.tempo.set(bpm);
  }

  toggle(): void {
    if (this.running()) this.stop();
    else this.start();
  }

  start(): void {
    if (this.running()) return;
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } catch {
      this.audio = undefined; // no Web Audio: the beat is only shown
    }
    this.running.set(true);
    this.nextBeat = 0;
    this.nextTime = this.now() + 0.05;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), TICK_MS);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.visuals.forEach(clearTimeout);
    this.visuals = [];
    this.running.set(false);
    this.beat.set(-1);
  }

  /** seconds on the audio clock, or the page clock without audio */
  private now(): number {
    return this.audio ? this.audio.currentTime : performance.now() / 1000;
  }

  private schedule(): void {
    const horizon = this.now() + LOOKAHEAD_S;
    while (this.nextTime < horizon) {
      const { beats, accents } = this.meter();
      const beat = this.nextBeat % beats;
      this.click(this.nextTime, beat === 0 ? 2 : accents.has(beat) ? 1 : 0);
      this.show(beat, this.nextTime);
      // the tempo is read per beat, so changes apply at once
      this.nextTime += 60 / this.tempo();
      this.nextBeat = beat + 1;
    }
  }

  private show(beat: number, at: number): void {
    const delay = Math.max(0, (at - this.now()) * 1000);
    const t = setTimeout(() => {
      this.visuals = this.visuals.filter((v) => v !== t);
      if (!this.running()) return;
      this.beat.set(beat);
      this.count.update((c) => c + 1);
    }, delay);
    this.visuals.push(t);
  }

  private click(at: number, accent: 0 | 1 | 2): void {
    const ctx = this.audio;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent === 2 ? 1760 : accent === 1 ? 1320 : 880;
    gain.gain.setValueAtTime(accent ? 0.35 : 0.22, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.05);
  }
}
