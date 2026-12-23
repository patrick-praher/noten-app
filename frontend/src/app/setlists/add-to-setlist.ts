import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SetlistsService } from '../api/api/setlists.service';
import { Setlist } from '../api/model/setlist';
import { SetlistSummary } from '../api/model/setlistSummary';
import { NewSetlist, NewSetlistDialog } from './new-setlist-dialog';

/** Menu "Zur Setlist": appends pieces to an existing setlist or to a new one. */
@Component({
  selector: 'app-add-to-setlist',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatIconButton, MatIcon, MatMenu, MatMenuItem, MatMenuTrigger, MatTooltip],
  template: `
    @if (iconOnly()) {
      <button mat-icon-button type="button" [matMenuTriggerFor]="menu" (menuOpened)="load()"
              i18n-aria-label aria-label="Zur Setlist hinzufügen" i18n-matTooltip matTooltip="Zur Setlist"><mat-icon>playlist_add</mat-icon></button>
    } @else {
      <button mat-button type="button" [matMenuTriggerFor]="menu" (menuOpened)="load()" [disabled]="!pieceIds().length">
        <mat-icon>playlist_add</mat-icon> <ng-container i18n>Zur Setlist</ng-container>
      </button>
    }
    <mat-menu #menu="matMenu">
      @for (s of setlists(); track s.id) {
        <button mat-menu-item (click)="add(s)">
          <mat-icon>queue_music</mat-icon> {{ s.name }} <span class="hint">{{ s.entryCount }}</span>
        </button>
      } @empty {
        @if (loaded()) { <div class="empty" i18n>Noch keine Setlists</div> }
      }
      <button mat-menu-item (click)="createNew()"><mat-icon>add</mat-icon> <ng-container i18n>Neue Setlist …</ng-container></button>
    </mat-menu>
  `,
  styles: `
    .hint { margin-left: 8px; color: var(--mat-sys-on-surface-variant); }
    .empty { padding: 8px 16px; color: var(--mat-sys-on-surface-variant); font: var(--mat-sys-body-medium); }
  `,
})
export class AddToSetlist {
  private readonly api = inject(SetlistsService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);

  readonly pieceIds = input.required<string[]>();
  readonly iconOnly = input(false);
  readonly added = output<Setlist>();

  readonly setlists = signal<SetlistSummary[]>([]);
  readonly loaded = signal(false);

  load(): void {
    this.api.listSetlists().subscribe((list) => {
      this.setlists.set(list);
      this.loaded.set(true);
    });
  }

  async add(target: Pick<SetlistSummary, 'id' | 'name'>): Promise<void> {
    try {
      const setlist = await firstValueFrom(this.api.appendToSetlist({ setlistId: target.id, setlistAppend: { pieceIds: this.pieceIds() } }));
      this.done(setlist, this.pieceIds().length);
    } catch {
      this.snack.open($localize`Konnte nicht zur Setlist hinzugefügt werden`, 'OK', { duration: 5000 });
    }
  }

  async createNew(): Promise<void> {
    const input = await firstValueFrom(this.dialog.open<NewSetlistDialog, void, NewSetlist>(NewSetlistDialog).afterClosed());
    if (!input) return;
    try {
      const setlist = await firstValueFrom(this.api.createSetlist({ setlistInput: {
        name: input.name, date: input.date, entries: this.pieceIds().map((pieceId) => ({ pieceId })),
      } }));
      this.done(setlist, this.pieceIds().length);
    } catch {
      this.snack.open($localize`Die Setlist konnte nicht angelegt werden`, 'OK', { duration: 5000 });
    }
  }

  private done(setlist: Setlist, count: number): void {
    this.added.emit(setlist);
    const message = count === 1
      ? $localize`1 Stück in „${setlist.name}:setlist:“ (${setlist.entries.length}:total:)`
      : $localize`${count}:count: Stücke in „${setlist.name}:setlist:“ (${setlist.entries.length}:total:)`;
    this.snack.open(message, $localize`Öffnen`, { duration: 5000 })

      .onAction().subscribe(() => void this.router.navigate(['/setlists', setlist.id]));
  }
}
