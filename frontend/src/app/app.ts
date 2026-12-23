import { Component, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatToolbarModule } from '@angular/material/toolbar';
import { filter, take } from 'rxjs';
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
  private readonly snack = inject(MatSnackBar);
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

  logout(): void {
    void this.auth.logout();
  }
}
