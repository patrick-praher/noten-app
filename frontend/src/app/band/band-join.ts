import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Band, normalizeCode } from '../shared/band';

/** Opened from the QR code (/band/CODE): read along or be the remote (#35). */
@Component({
  selector: 'app-band-join',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, RouterLink],
  template: `
    <h1 i18n>Band-Session beitreten</h1>
    <p class="code">{{ normalized() }}</p>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <div class="choices">
      <button mat-flat-button (click)="join('follower')" [disabled]="busy()">
        <mat-icon>visibility</mat-icon> <ng-container i18n>Noten mitlesen</ng-container>
      </button>
      <button mat-stroked-button (click)="join('remote')" [disabled]="busy()">
        <mat-icon>settings_remote</mat-icon> <ng-container i18n>Als Fernbedienung umblättern</ng-container>
      </button>
      <a mat-button routerLink="/" i18n>Abbrechen</a>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 24px 16px; text-align: center; }
    h1 { margin: 0; font-size: 1.5rem; }
    .code { margin: 0; font: 600 2.4rem/1.2 monospace; letter-spacing: .2em; }
    .choices { display: flex; flex-direction: column; gap: 12px; width: min(360px, 100%); }
    .error { color: var(--mat-sys-error); margin: 0; }
  `,
})
export class BandJoin {
  private readonly band = inject(Band);
  private readonly router = inject(Router);

  readonly code = input.required<string>();
  readonly busy = signal(false);
  readonly error = signal('');

  normalized(): string {
    return normalizeCode(this.code());
  }

  async join(role: 'follower' | 'remote'): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      if (!(await this.band.join(this.code(), role))) {
        this.error.set($localize`Keine Session mit diesem Code.`);
        return;
      }
      void this.router.navigateByUrl(role === 'remote' ? '/band/remote' : '/');
    } catch {
      this.error.set($localize`Das hat nicht geklappt – bitte noch einmal versuchen.`);
    } finally {
      this.busy.set(false);
    }
  }
}
