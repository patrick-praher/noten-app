import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import qrcode from 'qrcode-generator';
import { Band, CODE_PATTERN, joinUrl, normalizeCode } from '../shared/band';

/** Start, show (code + QR) or join a band session (#35). */
@Component({
  selector: 'app-band-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <h2 mat-dialog-title i18n>Band-Modus</h2>
    <mat-dialog-content>
      @if (band.code(); as code) {
        <p class="code" [attr.aria-label]="codeLabel()">{{ code }}</p>
        @if (band.role() === 'leader') {
          <div class="qr" [innerHTML]="qr()"></div>
          <p class="hint" i18n>Andere Tablets und Handys scannen den Code oder öffnen Notenbank → Band-Modus und geben ihn ein. Sie folgen deinen Stücken und Seiten.</p>
        } @else if (band.role() === 'follower') {
          <p class="hint" i18n>Du folgst den Stücken und Seiten der Leitung.</p>
        } @else {
          <p class="hint" i18n>Dieses Gerät blättert für die Leitung um.</p>
        }
        <p class="status" role="status">
          <mat-icon>{{ band.connected() ? 'wifi' : 'wifi_off' }}</mat-icon> {{ status() }}
        </p>
      } @else {
        <button mat-flat-button class="wide" (click)="start()" [disabled]="busy()">
          <mat-icon>groups</mat-icon> <ng-container i18n>Session leiten</ng-container>
        </button>
        <p class="or" i18n>oder einer Session beitreten:</p>
        <mat-form-field appearance="outline" class="wide">
          <mat-label i18n>Code</mat-label>
          <input matInput #codeInput autocomplete="off" autocapitalize="characters" maxlength="8" [value]="code()"
                 (input)="code.set(codeInput.value)" (keydown.enter)="join('follower')" />
        </mat-form-field>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <div class="join">
          <button mat-stroked-button (click)="join('follower')" [disabled]="busy() || !valid()">
            <mat-icon>visibility</mat-icon> <ng-container i18n>Mitlesen</ng-container>
          </button>
          <button mat-stroked-button (click)="join('remote')" [disabled]="busy() || !valid()">
            <mat-icon>settings_remote</mat-icon> <ng-container i18n>Fernbedienung</ng-container>
          </button>
        </div>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (band.code()) {
        @if (band.role() === 'remote') {
          <button mat-button (click)="openRemote()"><ng-container i18n>Fernbedienung öffnen</ng-container></button>
        }
        <button mat-button (click)="leave()">
          @if (band.role() === 'leader') { <ng-container i18n>Session beenden</ng-container> } @else { <ng-container i18n>Verlassen</ng-container> }
        </button>
      }
      <button mat-button mat-dialog-close i18n>Schließen</button>
    </mat-dialog-actions>
  `,
  styles: `
    .code { margin: 0; text-align: center; font: 600 2.6rem/1.2 monospace; letter-spacing: .2em; }
    .qr { display: flex; justify-content: center; margin: 8px 0; }
    .qr ::ng-deep svg { width: 200px; height: 200px; background: white; border-radius: 8px; }
    .hint, .or { color: var(--mat-sys-on-surface-variant); }
    .status { display: flex; align-items: center; gap: 8px; }
    .wide { width: 100%; }
    .join { display: flex; gap: 8px; flex-wrap: wrap; }
    .join button { flex: 1; }
    .error { color: var(--mat-sys-error); margin: 0 0 8px; }
  `,
})
export class BandDialog {
  readonly band = inject(Band);
  private readonly ref = inject(MatDialogRef<BandDialog>);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

  readonly code = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly valid = computed(() => CODE_PATTERN.test(normalizeCode(this.code())));
  readonly codeLabel = computed(() => $localize`Code ${(this.band.code() ?? '').split('').join(' ')}:code:`);
  readonly qr = computed(() => {
    const code = this.band.code();
    if (!code) return '';
    const qr = qrcode(0, 'M');
    qr.addData(joinUrl(code));
    qr.make();
    // generated SVG of our own URL, no user input
    return this.sanitizer.bypassSecurityTrustHtml(qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }));
  });
  readonly status = computed(() => {
    const m = this.band.members();
    if (!this.band.connected()) return $localize`Verbinde …`;
    if (this.band.role() !== 'leader' && !m.leaderOnline) return $localize`Warte auf die Leitung …`;
    return $localize`${m.followers}:followers: lesen mit · ${m.remotes}:remotes: Fernbedienungen`;
  });

  async start(): Promise<void> {
    this.busy.set(true);
    try {
      await this.band.start();
    } catch {
      this.error.set($localize`Das hat nicht geklappt – bitte noch einmal versuchen.`);
    } finally {
      this.busy.set(false);
    }
  }

  async join(role: 'follower' | 'remote'): Promise<void> {
    if (!this.valid()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (!(await this.band.join(this.code(), role))) {
        this.error.set($localize`Keine Session mit diesem Code.`);
        return;
      }
      if (role === 'remote') this.openRemote();
      else this.ref.close();
    } catch {
      this.error.set($localize`Das hat nicht geklappt – bitte noch einmal versuchen.`);
    } finally {
      this.busy.set(false);
    }
  }

  openRemote(): void {
    this.ref.close();
    void this.router.navigateByUrl('/band/remote');
  }

  leave(): void {
    this.band.leave();
  }
}
