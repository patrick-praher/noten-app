import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { Piece, PiecesService } from '../api';
import { MAX_TEMPO, Metronome, MIN_TEMPO } from './metronome';

/** Without the server-managed fields, for a full update of the piece. */
export function pieceInputOf(p: Piece) {
  const { id, version, files, createdAt, updatedAt, lastPlayedAt, ...input } = p;
  return input;
}

/**
 * Controls of the viewer's metronome: tempo (buttons, slider, tapping), start/stop and the
 * beats of the bar. A changed tempo can be saved as the piece's tempo.
 */
@Component({
  selector: 'app-metronome-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatSliderModule],
  template: `
    <header>
      <h2 i18n>Metronom</h2>
      <button mat-icon-button (click)="closed.emit()" i18n-aria-label aria-label="Schließen"><mat-icon>close</mat-icon></button>
    </header>

    <div class="beats" aria-hidden="true">
      @for (b of beats(); track b) {
        <span class="dot" [class.accent]="m.meter().accents.has(b)" [class.on]="m.beat() === b"></span>
      }
    </div>

    <div class="tempo">
      <button mat-icon-button (click)="m.setTempo(m.tempo() - 1)" i18n-aria-label aria-label="Langsamer"><mat-icon>remove</mat-icon></button>
      <output aria-live="polite"><strong>{{ m.tempo() }}</strong> <small>BPM</small></output>
      <button mat-icon-button (click)="m.setTempo(m.tempo() + 1)" i18n-aria-label aria-label="Schneller"><mat-icon>add</mat-icon></button>
    </div>
    <mat-slider class="slider" [min]="min" [max]="max" step="1">
      <input matSliderThumb [value]="m.tempo()" (valueChange)="m.setTempo($event)" i18n-aria-label aria-label="Tempo" />
    </mat-slider>
    <p class="meter" i18n>Takt {{ timeSignature() }}</p>

    <div class="actions">
      <button mat-stroked-button (click)="m.tap()" i18n-title title="Im Tempo mehrmals tippen">
        <mat-icon>touch_app</mat-icon> <ng-container i18n>Tippen</ng-container>
      </button>
      <button mat-flat-button (click)="m.toggle()" [attr.aria-pressed]="m.running()">
        <mat-icon>{{ m.running() ? 'stop' : 'play_arrow' }}</mat-icon>
        @if (m.running()) { <ng-container i18n>Stopp</ng-container> } @else { <ng-container i18n>Start</ng-container> }
      </button>
    </div>
    @if (piece(); as p) {
      @if (p.tempo !== m.tempo()) {
        <button mat-button class="save" (click)="save(p)" [disabled]="saving()">
          <mat-icon>save</mat-icon> {{ saveLabel() }}
        </button>
      }
    }
  `,
  styles: `
    :host { display: block; position: absolute; right: 12px; bottom: 64px; z-index: 2; width: min(340px, calc(100% - 24px));
      padding: 8px 16px 12px; border-radius: 16px; background: var(--mat-sys-surface); color: var(--mat-sys-on-surface);
      box-shadow: var(--mat-sys-level3); user-select: none; }
    header { display: flex; align-items: center; justify-content: space-between; }
    h2 { margin: 0; font-size: 1.2rem; }
    .beats { display: flex; justify-content: center; gap: 10px; margin: 8px 0; flex-wrap: wrap; }
    .dot { width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--mat-sys-outline); }
    .dot.accent { border-color: var(--mat-sys-primary); }
    .dot.on { background: var(--mat-sys-primary); border-color: var(--mat-sys-primary); }
    .dot.on:not(.accent) { background: var(--mat-sys-secondary); border-color: var(--mat-sys-secondary); }
    .tempo { display: flex; align-items: center; justify-content: center; gap: 16px; }
    output strong { font-size: 2.2rem; font-variant-numeric: tabular-nums; }
    output small { color: var(--mat-sys-on-surface-variant); }
    .slider { width: 100%; margin: 0; }
    .meter { margin: 0; text-align: center; color: var(--mat-sys-on-surface-variant); }
    .actions { display: flex; justify-content: space-between; gap: 8px; margin-top: 8px; }
    .actions button { flex: 1; }
    .save { width: 100%; margin-top: 4px; }
  `,
})
export class MetronomePanel {
  readonly m = inject(Metronome);
  private readonly api = inject(PiecesService);
  private readonly snack = inject(MatSnackBar);

  readonly piece = input<Piece | undefined>();
  readonly closed = output<void>();
  /** the piece after its tempo was saved */
  readonly pieceChange = output<Piece>();

  readonly min = MIN_TEMPO;
  readonly max = MAX_TEMPO;
  readonly saving = signal(false);
  readonly beats = computed(() => Array.from({ length: this.m.meter().beats }, (_, i) => i));
  readonly timeSignature = computed(() => this.piece()?.timeSignature || '4/4');
  readonly saveLabel = computed(() => $localize`${this.m.tempo()}:tempo: BPM als Tempo des Stücks speichern`);

  async save(p: Piece): Promise<void> {
    this.saving.set(true);
    try {
      const updated = await firstValueFrom(this.api.updatePiece({
        pieceId: p.id, ifMatch: `"${p.version}"`, pieceInput: { ...pieceInputOf(p), tempo: this.m.tempo() },
      }));
      this.pieceChange.emit(updated);
      this.snack.open($localize`Tempo gespeichert`, undefined, { duration: 2000 });
    } catch (e) {
      const conflict = e instanceof HttpErrorResponse && e.status === 409;
      this.snack.open(conflict ? $localize`Das Stück wurde inzwischen geändert – bitte neu laden.` : $localize`Tempo konnte nicht gespeichert werden.`,
        'OK', { duration: 6000 });
    } finally {
      this.saving.set(false);
    }
  }
}

/** Shown while the metronome runs and its panel is closed: blinks on the beat, opens the panel. */
@Component({
  selector: 'app-metronome-indicator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <button type="button" (click)="opened.emit()" [class]="flashClass()"
            [attr.aria-label]="label()">
      <span>{{ m.tempo() }}</span>
    </button>
  `,
  styles: `
    :host { position: absolute; left: 12px; bottom: 8px; z-index: 2; }
    button { width: 48px; height: 48px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .7);
      background: rgba(0, 0, 0, .55); color: white; font: inherit; font-weight: 600; cursor: pointer; padding: 0; }
    // two identical animations: switching between them restarts the flash on every beat
    .a { animation: flash-a 250ms ease-out; }
    .b { animation: flash-b 250ms ease-out; }
    .accent { --flash: var(--mat-sys-primary); }
    @keyframes flash-a { from { background: var(--flash, var(--mat-sys-secondary)); } }
    @keyframes flash-b { from { background: var(--flash, var(--mat-sys-secondary)); } }
  `,
})
export class MetronomeIndicator {
  readonly m = inject(Metronome);
  readonly opened = output<void>();
  readonly flashClass = computed(() => (this.m.count() % 2 ? 'a' : 'b') + (this.m.beat() === 0 ? ' accent' : ''));
  readonly label = computed(() => $localize`Metronom ${this.m.tempo()}:tempo: BPM – öffnen`);
}
