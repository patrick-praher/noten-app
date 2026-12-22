import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { loginUrl } from './login-redirect';

@Component({
  selector: 'app-logged-out',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <section class="box">
      <mat-icon>logout</mat-icon>
      <h1>Abgemeldet</h1>
      <p>Du hast dich von der Noten-App abgemeldet.</p>
      <a mat-flat-button [href]="login"><mat-icon>login</mat-icon> Wieder anmelden</a>
    </section>
  `,
  styles: `
    .box { max-width: 420px; margin: 64px auto; padding: 24px; text-align: center; }
    .box > mat-icon { font-size: 48px; width: 48px; height: 48px; color: var(--mat-sys-primary); }
  `,
})
export class LoggedOut {
  readonly login = loginUrl('/');
}
