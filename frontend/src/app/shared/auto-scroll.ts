/**
 * Auto-scroll (#25): scrolls an element smoothly from top to bottom in a given time. The time
 * is per piece (saved in the piece settings), estimated from tempo and length until changed.
 */
import { DestroyRef, inject, Injectable, signal } from '@angular/core';

export const MIN_DURATION = 10;
export const MAX_DURATION = 3600;
const STEP = 1.15;
const SECONDS_PER_PAGE = 60;
const SONG_DEFAULT = 180;

export type ScrollState = 'off' | 'running' | 'paused';

export function clampDuration(seconds: number): number {
  return Math.round(Math.max(MIN_DURATION, Math.min(MAX_DURATION, seconds)));
}

/**
 * How long a piece takes when nothing is saved: a song line is about two bars, a page of
 * sheet music about a minute.
 */
export function estimateDuration(length: { pages?: number; lines?: number }, tempo?: number, beats = 4): number {
  if (length.pages) return clampDuration(length.pages * SECONDS_PER_PAGE);
  if (length.lines && tempo) return clampDuration((length.lines * 2 * beats * 60) / tempo);
  return SONG_DEFAULT;
}

/** "3:05" */
export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Pixels to scroll in this frame, from the distance still left and the time for the whole way. */
export function scrollStep(scrollable: number, seconds: number, dt: number): number {
  return seconds > 0 ? (scrollable / seconds) * dt : 0;
}

/** Seconds to stay at the bottom: a page that fits gets its whole time, else half a screen's. */
export function lingerAtEnd(scrollable: number, screen: number, seconds: number): number {
  if (scrollable <= 1) return seconds;
  return Math.min(seconds / 2, (screen / 2) * (seconds / scrollable));
}

/** Provided by a viewer; stops with it. */
@Injectable()
export class AutoScroll {
  readonly state = signal<ScrollState>('off');
  /** seconds for the whole piece */
  readonly duration = signal(SONG_DEFAULT);

  private el?: HTMLElement;
  /** part of the piece the element holds (one page of five: 0.2) */
  private share = 1;
  /** at the bottom: true when the viewer went on (next page), false to stop */
  private onEnd: () => boolean = () => false;
  private frame?: number;
  private last?: number;
  private carry = 0;
  /** time spent at the bottom (or on a page that fits the screen) */
  private held = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  setDuration(seconds: number): void {
    this.duration.set(clampDuration(seconds));
  }

  faster(): void {
    this.setDuration(this.duration() / STEP);
  }

  slower(): void {
    this.setDuration(this.duration() * STEP);
  }

  start(el: HTMLElement, options: { share?: number; onEnd?: () => boolean } = {}): void {
    this.el = el;
    this.share = options.share ?? 1;
    this.onEnd = options.onEnd ?? (() => false);
    this.state.set('running');
    this.held = 0;
    this.loop();
  }

  /** The element was replaced (next page): continue from its top. */
  restart(share = this.share): void {
    this.share = share;
    this.carry = 0;
    this.held = 0;
  }

  toggle(): void {
    if (this.state() === 'running') this.pause();
    else if (this.state() === 'paused') this.resume();
  }

  pause(): void {
    if (this.state() !== 'running') return;
    this.state.set('paused');
    this.cancel();
  }

  resume(): void {
    if (this.state() !== 'paused') return;
    this.state.set('running');
    this.loop();
  }

  stop(): void {
    this.cancel();
    this.state.set('off');
    this.el = undefined;
  }

  private cancel(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.last = undefined;
    this.carry = 0;
  }

  private loop(): void {
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(t: number): void {
    const el = this.el;
    if (!el || this.state() !== 'running') return;
    // a frame after a pause (hidden tab) must not jump
    const dt = this.last === undefined ? 0 : Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    const seconds = this.duration() * this.share;
    const max = el.scrollHeight - el.clientHeight;
    let atEnd = false;
    if (max > 1 && el.scrollTop < max - 1) {
      this.held = 0;
      const target = el.scrollTop + this.carry + scrollStep(max, seconds, dt);
      el.scrollTop = target;
      this.carry = Math.max(0, Math.min(1, target - el.scrollTop)); // browsers round to device pixels
    } else {
      // at the bottom the last lines still need reading: stay for half a screen's time
      this.held += dt;
      atEnd = this.held >= lingerAtEnd(max, el.clientHeight, seconds);
    }
    if (atEnd && !this.onEnd()) {
      this.stop();
      return;
    }
    this.loop();
  }
}
