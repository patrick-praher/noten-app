import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SetlistsService } from '../api/api/setlists.service';
import { SetlistSummary } from '../api/model/setlistSummary';
import { formatDay, today } from './dates';
import { NewSetlist, NewSetlistDialog } from './new-setlist-dialog';
import { SetlistPlay } from './setlist-play';

/** All setlists: coming dates first, then undated ones, then past ones. */
@Component({
  selector: 'app-setlist-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButton, MatIconButton, MatIcon, MatProgressBar],
  template: `
    <section class="page">
      <header class="head">
        <h1>Setlists</h1>
        <span class="spacer"></span>
        <button mat-flat-button type="button" (click)="create()"><mat-icon>add</mat-icon> <ng-container i18n>Neue Setlist</ng-container></button>
      </header>
      @if (loading()) { <mat-progress-bar mode="indeterminate" /> }
      <ul class="list">
        @for (s of setlists(); track s.id) {
          <li [class.past]="isPast(s)">
            <a class="row" [routerLink]="['/setlists', s.id]">
              <mat-icon>queue_music</mat-icon>
              <span class="text">
                <span class="name">{{ s.name }}@if (s.ownerName) { <mat-icon class="shared" [attr.aria-label]="sharedBy(s.ownerName)" [title]="sharedBy(s.ownerName)">group</mat-icon> } @else if (s.shared) { <mat-icon class="shared" i18n-aria-label aria-label="Geteilt" i18n-title title="Geteilt">share</mat-icon> }</span>
                <small>{{ day(s.date) }}{{ s.date ? ' · ' : '' }}<ng-container i18n>{s.entryCount, plural, =1 {1 Stück} other {{{ s.entryCount }} Stücke}}</ng-container></small>
              </span>
            </a>
            <button mat-icon-button type="button" (click)="playAll(s)" [disabled]="!s.entryCount"
                    [attr.aria-label]="playLabel(s.name)"><mat-icon>play_arrow</mat-icon></button>
          </li>
        } @empty {
          @if (!loading()) {
            <li class="empty" i18n>
              Noch keine Setlists. Lege eine an oder wähle in der Bibliothek Stücke aus und füge sie mit „Zur Setlist“ hinzu.
            </li>
          }
        }
      </ul>
    </section>
  `,
  styles: `
    .page { padding: 16px; max-width: 900px; margin: 0 auto; }
    .head { display: flex; align-items: center; gap: 12px; h1 { margin: 0; font: var(--mat-sys-headline-small); } }
    .spacer { flex: 1; }
    .list { list-style: none; padding: 0; margin: 12px 0; }
    li { display: flex; align-items: center; border-bottom: 1px solid var(--mat-sys-outline-variant); }
    li.past { opacity: 0.65; }
    .row { flex: 1; display: flex; align-items: center; gap: 16px; min-height: 64px; padding: 4px 8px;
           color: inherit; text-decoration: none; }
    .text { display: flex; flex-direction: column; min-width: 0; }
    .name { font: var(--mat-sys-title-medium); }
    .name mat-icon.shared { font-size: 18px; width: 18px; height: 18px; vertical-align: -3px; margin-left: 6px; color: var(--mat-sys-primary); }
    small { color: var(--mat-sys-on-surface-variant); }
    .empty { padding: 24px 8px; color: var(--mat-sys-on-surface-variant); border: 0; }
  `,
})
export class SetlistList {
  readonly playLabel = (name: string) => $localize`${name}:name: spielen`;
  readonly sharedBy = (name: string) => $localize`Geteilt von ${name}:name:`;
  private readonly api = inject(SetlistsService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly play = inject(SetlistPlay);

  readonly setlists = signal<SetlistSummary[]>([]);
  readonly loading = signal(true);
  private readonly todayIso = today();

  constructor() {
    this.api.listSetlists().subscribe({
      next: (list) => {
        this.setlists.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.snack.open($localize`Die Setlists konnten nicht geladen werden`,
 'OK', { duration: 5000 });
      },
    });
  }

  day(iso?: string): string {
    return formatDay(iso);
  }

  isPast(s: SetlistSummary): boolean {
    return !!s.date && s.date < this.todayIso;
  }

  async create(): Promise<void> {
    const input = await firstValueFrom(this.dialog.open<NewSetlistDialog, void, NewSetlist>(NewSetlistDialog).afterClosed());
    if (!input) return;
    const setlist = await firstValueFrom(this.api.createSetlist({ setlistInput: { name: input.name, date: input.date, entries: [] } }));
    void this.router.navigate(['/setlists', setlist.id]);
  }

  async playAll(s: SetlistSummary): Promise<void> {
    this.play.start(await firstValueFrom(this.api.getSetlist({ setlistId: s.id })));
  }
}
