import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { parseStrum, Stroke } from './strum';

const SYMBOL: Record<Stroke, string> = { D: '↓', U: '↑', d: '↓', u: '↑', x: '×', '-': '' };
const SPOKEN: Record<Stroke, string> = {
  D: $localize`ab`, U: $localize`auf`, d: $localize`leise ab`, u: $localize`leise auf`, x: $localize`gedämpft`, '-': $localize`Pause`,
};

/**
 * A strumming pattern as arrows with the counting below. "Abspielen" runs through it at the
 * tempo with a soft click per stroke, so the rhythm can be heard and followed.
 */
@Component({
  selector: 'app-strum-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconButton, MatIcon],
  template: `
    @let p = pattern();
    @if (p) {
      <div class="strum" [class.compact]="compact()" role="img" [attr.aria-label]="spoken()">
        @for (s of p.strokes; track $index) {
          <span [class]="slotClass(s, $index)">
            <span class="stroke">{{ symbol(s) }}</span>
            @if (!compact() && p.counts.length) { <span class="count">{{ p.counts[$index] }}</span> }
          </span>
        }
      </div>
      @if (!compact()) {
        <button mat-icon-button type="button" (click)="toggle()" [attr.aria-label]="playing() ? stopLabel : playLabel"
                [attr.aria-pressed]="playing()">
          <mat-icon>{{ playing() ? 'stop' : 'play_arrow' }}</mat-icon>
        </button>
      }
    } @else {
      <span class="raw">{{ text() }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 4px; }
    .strum { display: inline-flex; align-items: flex-end; gap: 1px; }
    .slot { display: inline-flex; flex-direction: column; align-items: center; min-width: 1.15em; border-radius: 4px; }
    .slot.beat:not(:first-child) { margin-left: 0.35em; }
    .stroke { font-size: 1.35em; font-weight: 700; line-height: 1.1; min-height: 1.1em; color: var(--mat-sys-on-surface); }
    .soft .stroke { font-weight: 400; color: var(--mat-sys-on-surface-variant); }
    .mute .stroke { color: var(--mat-sys-tertiary); }
    .count { font-size: 0.7em; color: var(--mat-sys-on-surface-variant); }
    .rest .count { opacity: 0.6; }
    .active { background: var(--mat-sys-primary-container); }
    .compact .slot { min-width: 0.8em; }
    .compact .stroke { font-size: 1em; }
    .raw { font-family: ui-monospace, Menlo, Consolas, monospace; }
  `,
})
export class StrumView {
  readonly text = input.required<string>();
  readonly beats = input(4);
  /** beats per minute; 80 when the song has none */
  readonly tempo = input<number | undefined>(undefined);
  /** small, without counting and play button (next to section labels) */
  readonly compact = input(false);

  readonly pattern = computed(() => parseStrum(this.text(), this.beats()));
  readonly playing = signal(false);
  readonly active = signal(-1);
  readonly stopLabel = $localize`Anhalten`;
  readonly playLabel = $localize`Abspielen`;
  readonly spoken = computed(() => $localize`Schlagmuster` + ': ' + (this.pattern()
?.strokes.map((s) => SPOKEN[s]).join(', ') ?? ''));

  private timer?: ReturnType<typeof setInterval>;
  private audio?: AudioContext;

  constructor() {
    effect(() => {
      this.pattern();
      untracked(() => this.stop());
    });
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      void this.audio?.close().catch(() => undefined);
    });
  }

  symbol(s: Stroke): string {
    return SYMBOL[s];
  }

  slotClass(s: Stroke, i: number): string {
    const p = this.pattern()!;
    return ['slot',
      p.perBeat && i % p.perBeat === 0 ? 'beat' : '',
      s === 'd' || s === 'u' ? 'soft' : s === 'x' ? 'mute' : s === '-' ? 'rest' : '',
      i === this.active() ? 'active' : ''].join(' ');
  }

  toggle(): void {
    if (this.playing()) {
      this.stop();
      return;
    }
    const p = this.pattern();
    if (!p) return;
    const bpm = Math.max(30, Math.min(300, this.tempo() || 80));
    const slotMs = p.perBeat ? 60000 / bpm / p.perBeat : (60000 / bpm) * this.beats() / p.strokes.length;
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } catch {
      this.audio = undefined; // no sound, the highlight still runs
    }
    let i = 0;
    const step = () => {
      this.active.set(i);
      this.click(p.strokes[i], i === 0);
      i = (i + 1) % p.strokes.length;
    };
    this.playing.set(true);
    step();
    this.timer = setInterval(step, slotMs);
  }

  private stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.playing.set(false);
    this.active.set(-1);
  }

  private click(stroke: Stroke, downbeat: boolean): void {
    const ctx = this.audio;
    if (!ctx || stroke === '-') return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = stroke === 'x' ? 220 : downbeat ? 1320 : stroke === 'D' || stroke === 'd' ? 880 : 660;
    const loud = stroke === 'd' || stroke === 'u' ? 0.08 : 0.2;
    gain.gain.setValueAtTime(loud, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.06);
  }
}
