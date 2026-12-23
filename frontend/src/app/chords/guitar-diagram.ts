import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { GuitarVoicing } from './guitar-shapes';

const LEFT = 19;
const TOP = 14;
const STRING_GAP = 10;
const FRET_GAP = 12;

/** Chord box for standard tuning: low E on the left, nut or fret number, barres and fingers. */
@Component({
  selector: 'app-guitar-diagram',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let g = geometry();
    <svg [attr.viewBox]="'0 0 ' + g.width + ' ' + g.height" role="img" [attr.aria-label]="ariaLabel()">
      @if (voicing().baseFret === 1) {
        <rect [attr.x]="left - 0.5" [attr.y]="top - 2.5" [attr.width]="g.neck + 1" height="3" class="ink" />
      } @else {
        <text [attr.x]="left - 7" [attr.y]="top + fretGap * 0.5 + 2.5" text-anchor="end" class="fret-no">{{ voicing().baseFret }}</text>
      }
      @for (f of g.fretLines; track f) {
        <line [attr.x1]="left" [attr.x2]="left + g.neck" [attr.y1]="f" [attr.y2]="f" class="line" />
      }
      @for (x of g.strings; track $index) {
        <line [attr.x1]="x" [attr.x2]="x" [attr.y1]="top" [attr.y2]="g.bottom" class="line" />
      }
      @for (b of g.barres; track $index) {
        <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.width" height="8" rx="4" class="ink" />
      }
      @for (d of g.dots; track $index) {
        @switch (d.kind) {
          @case ('muted') { <text [attr.x]="d.x" [attr.y]="top - 5" text-anchor="middle" class="marker">×</text> }
          @case ('open') { <circle [attr.cx]="d.x" [attr.cy]="top - 7" r="2.6" class="open" /> }
          @default {
            <circle [attr.cx]="d.x" [attr.cy]="d.y" r="4.2" class="ink" />
            @if (d.finger) { <text [attr.x]="d.x" [attr.y]="d.y + 2.2" text-anchor="middle" class="finger">{{ d.finger }}</text> }
          }
        }
      }
    </svg>
  `,
  styles: `
    :host { display: block; }
    svg { display: block; width: 100%; height: auto; overflow: visible; }
    .line { stroke: var(--mat-sys-on-surface-variant); stroke-width: 0.8; }
    .ink { fill: var(--mat-sys-on-surface); }
    .open { fill: none; stroke: var(--mat-sys-on-surface); stroke-width: 1; }
    .marker { font: 9px sans-serif; fill: var(--mat-sys-on-surface-variant); }
    .finger { font: 600 6px sans-serif; fill: var(--mat-sys-surface); }
    .fret-no { font: 7px sans-serif; fill: var(--mat-sys-on-surface-variant); }
  `,
})
export class GuitarDiagram {
  readonly voicing = input.required<GuitarVoicing>();
  readonly name = input('');

  readonly left = LEFT;
  readonly top = TOP;
  readonly fretGap = FRET_GAP;

  readonly geometry = computed(() => {
    const v = this.voicing();
    const rows = Math.max(4, ...v.frets);
    const neck = (v.frets.length - 1) * STRING_GAP;
    const bottom = TOP + rows * FRET_GAP;
    const xOf = (i: number) => LEFT + i * STRING_GAP;
    const yOf = (fret: number) => TOP + (fret - 0.5) * FRET_GAP;
    const barres = v.barres.map((fret) => {
      const on = v.frets.map((f, i) => (f === fret ? i : -1)).filter((i) => i >= 0);
      const from = Math.min(...on);
      const to = Math.max(...on);
      return { x: xOf(from) - 4.2, y: yOf(fret) - 4, width: (to - from) * STRING_GAP + 8.4 };
    }).filter((b) => Number.isFinite(b.x));
    return {
      width: LEFT + neck + 8,
      height: bottom + 3,
      neck,
      bottom,
      strings: v.frets.map((_, i) => xOf(i)),
      fretLines: Array.from({ length: rows + 1 }, (_, r) => TOP + r * FRET_GAP),
      barres,
      dots: v.frets.map((f, i) => ({
        kind: f < 0 ? 'muted' : f === 0 ? 'open' : 'fret',
        x: xOf(i),
        y: yOf(f),
        finger: v.fingers[i] || 0,
      })),
    };
  });

  readonly ariaLabel = computed(() => {
    const v = this.voicing();
    const frets = v.frets.map((f) => (f < 0 ? 'x' : f === 0 ? '0' : String(f + v.baseFret - 1))).join(' ');
    return $localize`Griffbild ${this.name()}:chord:: ${frets}:frets:`;

  });
}
