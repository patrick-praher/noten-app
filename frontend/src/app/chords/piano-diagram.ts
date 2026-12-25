import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PianoVoicing } from './chord-notes';

const WHITE_W = 10;
const WHITE_H = 42;
const BLACK_W = 6;
const BLACK_H = 26;
const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
/** black key pitch class → index of the white key left of it */
const BLACK_AFTER: Record<number, number> = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };

/** Keyboard from C with the chord's keys marked; a slash chord's bass in another colour. */
@Component({
  selector: 'app-piano-diagram',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let g = geometry();
    <svg [attr.viewBox]="'0 0 ' + g.width + ' ' + (whiteH + 1)" role="img" [attr.aria-label]="ariaLabel()">
      @for (k of g.whites; track k.key) {
        <rect [attr.x]="k.x" y="0.5" [attr.width]="whiteW" [attr.height]="whiteH" class="white" />
      }
      @for (k of g.blacks; track k.key) {
        <rect [attr.x]="k.x" y="0.5" [attr.width]="blackW" [attr.height]="blackH" rx="1" class="black" />
      }
      @for (d of g.dots; track d.key) {
        <circle [attr.cx]="d.x" [attr.cy]="d.y" r="2.8" [class]="d.bass ? 'dot bass' : 'dot'" />
      }
    </svg>
  `,
  styles: `
    :host { display: block; }
    svg { display: block; width: 100%; height: auto; }
    .white { fill: #fff; stroke: var(--mat-sys-outline); stroke-width: 0.7; }
    .black { fill: #222; }
    .dot { fill: var(--mat-sys-primary); stroke: #fff; stroke-width: 0.6; }
    .dot.bass { fill: var(--mat-sys-tertiary); }
  `,
})
export class PianoDiagram {
  readonly voicing = input.required<PianoVoicing>();
  readonly name = input('');

  readonly whiteW = WHITE_W;
  readonly whiteH = WHITE_H;
  readonly blackW = BLACK_W;
  readonly blackH = BLACK_H;

  readonly geometry = computed(() => {
    const v = this.voicing();
    const whites: { key: number; x: number }[] = [];
    const blacks: { key: number; x: number }[] = [];
    for (let key = 0; key < v.octaves * 12; key++) {
      const octave = Math.floor(key / 12);
      const pc = key % 12;
      const w = WHITE_PCS.indexOf(pc);
      if (w >= 0) whites.push({ key, x: 0.5 + (octave * 7 + w) * WHITE_W });
      else blacks.push({ key, x: 0.5 + (octave * 7 + BLACK_AFTER[pc] + 1) * WHITE_W - BLACK_W / 2 });
    }
    const dots = v.keys.map((key) => {
      const white = whites.find((k) => k.key === key);
      const black = blacks.find((k) => k.key === key);
      return white
        ? { key, x: white.x + WHITE_W / 2, y: WHITE_H - 7, bass: key === v.bass }
        : { key, x: (black?.x ?? -10) + BLACK_W / 2, y: BLACK_H - 6, bass: key === v.bass };
    });
    return { width: v.octaves * 7 * WHITE_W + 1, whites, blacks, dots };
  });

  readonly ariaLabel = computed(() => $localize`Klavier ${this.name()}:chord:: ${this.voicing().names.join(' ')}:notes:`
);
}
