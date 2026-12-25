import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect } from '@angular/material/select';
import { firstValueFrom, Observable } from 'rxjs';
import { SharePermission, ShareGrant, SharingService, UserRef } from '../api';

/** What is shared: the whole library, a piece or a setlist (#34) */
export type ShareTarget =
  | { kind: 'library' }
  | { kind: 'piece'; id: string; title: string }
  | { kind: 'setlist'; id: string; title: string };

/** One user in the dialog; no permission = not shared with them */
export interface ShareRow {
  userId: string;
  name: string;
  permission?: SharePermission;
}

/** Every user to pick, with what they have now; grants to users who no longer exist come last */
export function shareRows(users: UserRef[], grants: ShareGrant[]): ShareRow[] {
  const byUser = new Map(grants.map((g) => [g.userId, g]));
  const rows: ShareRow[] = users.map((u) => ({ userId: u.id, name: u.name, permission: byUser.get(u.id)?.permission }));
  for (const g of grants) {
    if (!users.some((u) => u.id === g.userId)) rows.push({ userId: g.userId, name: g.name ?? g.userId, permission: g.permission });
  }
  return rows;
}

export function grantsOf(rows: ShareRow[]): ShareGrant[] {
  return rows.filter((r) => r.permission).map((r) => ({ userId: r.userId, permission: r.permission! }));
}

/** Picks who sees or edits a piece, a setlist or the whole library. Closes with true when saved. */
@Component({
  selector: 'app-share-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButton, MatFormField, MatLabel, MatSelect, MatOption, MatIcon, MatProgressBar],
  template: `
    <h2 mat-dialog-title>{{ title }}</h2>
    <div mat-dialog-content>
      <p class="hint">{{ hint }}</p>
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      } @else if (!rows().length) {
        <p class="empty" i18n>Noch hat sich niemand sonst angemeldet. Wer sich einmal bei Notenbank anmeldet, erscheint hier.</p>
      } @else {
        <ul class="users">
          @for (r of rows(); track r.userId) {
            <li>
              <mat-icon aria-hidden="true">{{ r.permission ? 'person' : 'person_outline' }}</mat-icon>
              <span class="name">{{ r.name }}</span>
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label i18n>Zugriff</mat-label>
                <mat-select [value]="r.permission ?? ''" (valueChange)="set(r.userId, $event)" [attr.aria-label]="accessLabel(r.name)">
                  <mat-option value="" i18n>Nicht geteilt</mat-option>
                  <mat-option [value]="view" i18n>Ansehen</mat-option>
                  <mat-option [value]="edit" i18n>Bearbeiten</mat-option>
                </mat-select>
              </mat-form-field>
            </li>
          }
        </ul>
      }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    </div>
    <div mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close i18n>Abbrechen</button>
      <button mat-flat-button type="button" (click)="save()" [disabled]="loading() || saving()" i18n>Speichern</button>
    </div>
  `,
  styles: `
    .hint { margin: 0 0 12px; color: var(--mat-sys-on-surface-variant); max-width: 48ch; }
    .users { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; min-width: min(420px, 80vw); }
    li { display: flex; align-items: center; gap: 12px; }
    .name { flex: 1; overflow: hidden; text-overflow: ellipsis; }
    mat-form-field { width: 170px; }
    .error { color: var(--mat-sys-error); }
  `,
})
export class ShareDialog {
  private readonly target = inject<ShareTarget>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ShareDialog, boolean>);
  private readonly api = inject(SharingService);

  readonly view = SharePermission.VIEW;
  readonly edit = SharePermission.EDIT;
  readonly rows = signal<ShareRow[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly accessLabel = (name: string) => $localize`Zugriff für ${name}:name:`;

  readonly title = this.target.kind === 'library' ? $localize`Ganze Bibliothek teilen` : $localize`„${this.target.title}:title:“ teilen`;
  readonly hint = {
    library: $localize`Alle deine Stücke, auch künftige. Zeichnungen, Ansicht und Favoriten bleiben bei jeder Person für sich; löschen und teilen kannst nur du.`,
    piece: $localize`Zeichnungen, Ansicht und Favoriten bleiben bei jeder Person für sich; löschen und teilen kannst nur du.`,
    setlist: $localize`Die Stücke der Setlist können dann alle ansehen. „Bearbeiten“ erlaubt, die Setlist zu ändern.`,
  }[this.target.kind];

  constructor() {
    void this.load();
  }

  private grants(): Observable<ShareGrant[]> {
    const t = this.target;
    return t.kind === 'library' ? this.api.getLibraryShares()
      : t.kind === 'piece' ? this.api.getPieceShares({ pieceId: t.id })
        : this.api.getSetlistShares({ setlistId: t.id });
  }

  private async load(): Promise<void> {
    try {
      const [users, grants] = await Promise.all([firstValueFrom(this.api.listUsers()), firstValueFrom(this.grants())]);
      this.rows.set(shareRows(users, grants));
    } catch (e) {
      this.error.set(message(e));
    } finally {
      this.loading.set(false);
    }
  }

  set(userId: string, permission: SharePermission | ''): void {
    this.rows.update((rows) => rows.map((r) => (r.userId === userId ? { ...r, permission: permission || undefined } : r)));
  }

  async save(): Promise<void> {
    const t = this.target;
    const shareGrant = grantsOf(this.rows());
    this.saving.set(true);
    try {
      await firstValueFrom(t.kind === 'library' ? this.api.saveLibraryShares({ shareGrant })
        : t.kind === 'piece' ? this.api.savePieceShares({ pieceId: t.id, shareGrant })
          : this.api.saveSetlistShares({ setlistId: t.id, shareGrant }));
      this.ref.close(true);
    } catch (e) {
      this.error.set(message(e));
    } finally {
      this.saving.set(false);
    }
  }
}

function message(e: unknown): string {
  const err = e as HttpErrorResponse;
  return err?.error?.detail ?? $localize`Teilen hat nicht geklappt.`;
}
