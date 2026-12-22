import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../api/api/auth.service';
import { CurrentUser } from '../api/model/currentUser';

/** The logged-in user and login/logout actions. */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly api = inject(AuthService);
  private readonly router = inject(Router);

  readonly user = signal<CurrentUser | undefined>(undefined);

  async load(): Promise<CurrentUser> {
    const u = await firstValueFrom(this.api.getCurrentUser());
    this.user.set(u);
    return u;
  }

  async claimLocalData(): Promise<number> {
    const r = await firstValueFrom(this.api.claimLocalData());
    await this.load();
    return r.claimed;
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.api.logout());
    this.user.set(undefined);
    // a page that makes no API calls, otherwise the still active SSO session would log in again
    await this.router.navigate(['/logged-out']);
  }
}
