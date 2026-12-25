import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Band } from '../shared/band';

/** A phone as page turner for the leader (#35): two big buttons. */
@Component({
  selector: 'app-band-remote',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, RouterLink],
  template: `
    @if (band.code() && band.role() === 'remote') {
      <p class="now" aria-live="polite">
        @if (band.state(); as s) { <strong>{{ s.title }}</strong> <span>{{ pageLabel() }}</span> }
        @else { {{ waiting() }} }
      </p>
      <div class="buttons">
        <button type="button" class="turn" (click)="band.turn('prev')" [disabled]="!band.connected()">
          <mat-icon>arrow_back</mat-icon> <span i18n>Zurück</span>
        </button>
        <button type="button" class="turn next" (click)="band.turn('next')" [disabled]="!band.connected()">
          <mat-icon>arrow_forward</mat-icon> <span i18n>Weiter</span>
        </button>
      </div>
      <p class="code">{{ band.code() }} · <button mat-button (click)="band.leave()" i18n>Verlassen</button></p>
    } @else {
      <p class="now" i18n>Keine Band-Session. Tritt über Band-Modus mit dem Code der Leitung bei.</p>
      <a mat-stroked-button routerLink="/" i18n>Zur Bibliothek</a>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 16px; padding: 16px; height: calc(100dvh - 64px); box-sizing: border-box; }
    .now { margin: 0; text-align: center; font-size: 1.1rem; display: flex; flex-direction: column; gap: 4px; }
    .now span { color: var(--mat-sys-on-surface-variant); }
    .buttons { flex: 1; display: flex; flex-direction: column; gap: 16px; }
    .turn { flex: 1; display: flex; align-items: center; justify-content: center; gap: 12px; border: 0; border-radius: 24px;
      font-family: inherit; font-size: 1.6rem; font-weight: 600; cursor: pointer; touch-action: manipulation;
      background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface); }
    .turn.next { flex: 2; background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); }
    .turn mat-icon { width: 40px; height: 40px; font-size: 40px; }
    .turn:disabled { opacity: .5; }
    .code { margin: 0; text-align: center; font-family: monospace; }
  `,
})
export class BandRemote {
  readonly band = inject(Band);
  readonly pageLabel = computed(() => {
    const s = this.band.state();
    return s?.kind === 'SHEET' ? $localize`Seite ${(s.page ?? 0) + 1}:page:` : '';
  });
  readonly waiting = computed(() => (this.band.members().leaderOnline ? $localize`Die Leitung hat noch kein Stück geöffnet.` : $localize`Warte auf die Leitung …`));
}
