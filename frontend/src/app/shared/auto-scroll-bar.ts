import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AutoScroll, formatDuration } from './auto-scroll';

/** Floating controls while auto-scrolling: pause, speed, stop. */
@Component({
  selector: 'app-auto-scroll-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule],
  template: `
    <div class="pill" role="toolbar" i18n-aria-label aria-label="Automatisch scrollen">
      <button mat-icon-button (click)="scroll.toggle()" [attr.aria-label]="running() ? pauseLabel : resumeLabel">
        <mat-icon>{{ running() ? 'pause' : 'play_arrow' }}</mat-icon>
      </button>
      <button mat-icon-button (click)="change('slower')" i18n-aria-label aria-label="Langsamer"><mat-icon>remove</mat-icon></button>
      <output class="time" i18n-title title="Zeit für das ganze Stück" aria-live="polite">{{ time() }}</output>
      <button mat-icon-button (click)="change('faster')" i18n-aria-label aria-label="Schneller"><mat-icon>add</mat-icon></button>
      <button mat-icon-button (click)="scroll.stop()" i18n-aria-label aria-label="Automatisch scrollen beenden"><mat-icon>close</mat-icon></button>
    </div>
  `,
  styles: `
    :host { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); z-index: 2; }
    .pill { display: flex; align-items: center; gap: 2px; padding: 0 4px; border-radius: 28px;
      background: var(--mat-sys-inverse-surface); color: var(--mat-sys-inverse-on-surface);
      --mat-icon-button-icon-color: var(--mat-sys-inverse-on-surface); box-shadow: var(--mat-sys-level2); }
    .time { min-width: 3.5em; text-align: center; font-variant-numeric: tabular-nums; font-weight: 500; }
  `,
})
export class AutoScrollBar {
  readonly scroll = inject(AutoScroll);
  /** the user changed the speed: the new time for the whole piece */
  readonly durationChange = output<number>();

  readonly running = computed(() => this.scroll.state() === 'running');
  readonly time = computed(() => formatDuration(this.scroll.duration()));
  readonly pauseLabel = $localize`Pause`;
  readonly resumeLabel = $localize`Weiter scrollen`;

  change(how: 'faster' | 'slower'): void {
    if (how === 'faster') this.scroll.faster();
    else this.scroll.slower();
    this.durationChange.emit(this.scroll.duration());
  }
}
