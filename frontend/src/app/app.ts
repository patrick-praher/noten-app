import { Component, computed, inject, Injector, signal } from '@angular/core';
import { Band } from './shared/band';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatToolbarModule } from '@angular/material/toolbar';
import { filter, firstValueFrom, take } from 'rxjs';
import { OfflineStore } from './shared/offline';
import { MatDialog } from '@angular/material/dialog';
import { Auth } from './auth/auth';
import { AppUpdate } from './shared/app-update';
import { currentLanguage, Language, LANGUAGES, switchLanguage } from './shared/language';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatToolbarModule, MatIconModule, MatButtonModule, MatMenuModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  readonly auth = inject(Auth);
  /** started here: sends what waited offline and refreshes the offline copies (#28) */
  readonly offline = inject(OfflineStore);
  readonly offlineHint = () => $localize`Ohne Internet: offline verfügbare Stücke und Setlists gehen weiter, Änderungen der Ansicht werden später übertragen.`;
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);
  readonly languages = LANGUAGES;
  readonly language = currentLanguage();

  constructor() {
    inject(AppUpdate).start();
    // load the user once the first route is known – but not on the logout page,
    // where an API call would immediately log in again via the SSO session
    inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd), take(1)).subscribe((e) => {
      if (!e.urlAfterRedirects.startsWith('/logged-out')) void this.loadUser();
    });
  }

  private async loadUser(): Promise<void> {
    const user = await this.auth.load();
    if (user.authEnabled && user.unclaimedPieces > 0) {
      this.snack.open($localize`${user.unclaimedPieces}:count: Stücke von vor der Anmeldung übernehmen?`, $localize`Übernehmen`, { duration: 15000 })
        .onAction().subscribe(async () => {
          const n = await this.auth.claimLocalData();
          this.snack.open($localize`${n}:count: Stücke übernommen – Seite wird neu geladen`, undefined, { duration: 2000 });
          setTimeout(() => window.location.reload(), 1500);
        });
    }
  }

  setLanguage(lang: Language): void {
    switchLanguage(lang);
  }

  /** loaded when first used: keeps the pitch detection out of the start bundle */
  readonly band = inject(Band);
  readonly bandLabel = computed(() => (this.band.active() ? $localize`Band-Modus: ${this.band.code()}:code:` : $localize`Band-Modus`));

  async openBand(): Promise<void> {
    const { BandDialog } = await import('./band/band-dialog');
    this.dialog.open(BandDialog, { autoFocus: false, width: 'min(420px, 95vw)' });
  }

  async openTuner(): Promise<void> {
    const { TunerDialog } = await import('./shared/tuner');
    this.dialog.open(TunerDialog, { autoFocus: false });
  }

  readonly restoring = signal(false);

  /** Adds the content of a backup ZIP (#29); pieces already there are skipped. */
  async restore(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.restoring.set(true);
    const busy = this.snack.open($localize`Sicherung wird eingespielt …`);
    try {
      const { LibraryService } = await import('./api/api/library.service');
      const r = await firstValueFrom(this.injector.get(LibraryService).importLibrary({ file }));
      busy.dismiss();
      const parts = [
        $localize`Stücke hinzugefügt: ${r.pieces}:count:`,
        r.skippedPieces ? $localize`schon vorhanden: ${r.skippedPieces}:count:` : '',
        r.setlists ? $localize`Setlists: ${r.setlists}:count:` : '',
        r.warnings.length ? $localize`Hinweise: ${r.warnings.length}:count: (siehe Konsole)` : '',
      ].filter(Boolean);
      r.warnings.forEach((w) => console.warn(w));
      this.snack.open(parts.join(' · '), $localize`Neu laden`, { duration: 15000 }).onAction().subscribe(() => window.location.reload());
    } catch (e) {
      busy.dismiss();
      const detail = (e as { error?: { detail?: string } }).error?.detail;
      this.snack.open($localize`Sicherung konnte nicht eingespielt werden` + (detail ? `: ${detail}` : ''), 'OK', { duration: 10000 });
    } finally {
      this.restoring.set(false);
    }
  }

  /** Who sees or edits all of the user's pieces (#34); loaded on demand */
  async shareLibrary(): Promise<void> {
    const { ShareDialog } = await import('./shared/share-dialog');
    const saved = await firstValueFrom(this.dialog.open(ShareDialog, { data: { kind: 'library' }, maxWidth: '95vw' }).afterClosed());
    if (saved) this.snack.open($localize`Freigabe gespeichert`, undefined, { duration: 3000 });
  }

  logout(): void {
    void this.auth.logout();
  }
}
