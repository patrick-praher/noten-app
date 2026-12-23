import { Component, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatToolbarModule } from '@angular/material/toolbar';
import { filter, take } from 'rxjs';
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
  async openTuner(): Promise<void> {
    const { TunerDialog } = await import('./shared/tuner');
    this.dialog.open(TunerDialog, { autoFocus: false });
  }

  logout(): void {
    void this.auth.logout();
  }
}
