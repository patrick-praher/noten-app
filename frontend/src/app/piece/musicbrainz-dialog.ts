import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { firstValueFrom } from 'rxjs';
import { MetadataService, MetadataSuggestion, MusicBrainzMatch } from '../api';

export interface MusicBrainzDialogData {
  pieceId: string;
  title: string;
  artist?: string;
}

/** Duration as m:ss */
export function minutes(seconds: number | undefined): string {
  if (seconds === undefined) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** One line under a match: artists · year · release · length */
export function matchDetails(m: MusicBrainzMatch): string {
  return [m.artists.join(', '), m.year, m.release, minutes(m.lengthSeconds)].filter((x) => x !== undefined && x !== '').join(' · ');
}

/**
 * Looks the piece up in MusicBrainz (#24): the user picks the recording that is this piece, and
 * its data becomes suggestions. Closes with all suggestions of the piece, or nothing.
 */
@Component({
  selector: 'app-musicbrainz-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatDialogModule, MatButton, MatFormField, MatLabel, MatInput, MatIcon, MatProgressSpinner],
  template: `
    <h2 mat-dialog-title i18n>Bei MusicBrainz suchen</h2>
    <div mat-dialog-content>
      <form class="query" (ngSubmit)="search()">
        <mat-form-field appearance="outline">
          <mat-label i18n>Titel</mat-label>
          <input matInput name="title" required maxlength="300" [ngModel]="title()" (ngModelChange)="title.set($event)" />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label i18n>Künstler</mat-label>
          <input matInput name="artist" maxlength="200" [ngModel]="artist()" (ngModelChange)="artist.set($event)" />
        </mat-form-field>
        <button mat-stroked-button type="submit" [disabled]="busy() || !title().trim()">
          <mat-icon>search</mat-icon> <ng-container i18n>Suchen</ng-container>
        </button>
      </form>

      @if (busy()) {
        <div class="busy"><mat-spinner diameter="32" /></div>
      } @else if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      } @else if (matches(); as list) {
        @if (list.length) {
          <p class="hint" i18n>Welche Aufnahme ist dieses Stück? Ihre Daten erscheinen als Vorschläge.</p>
          <ul>
            @for (m of list; track m.recordingId) {
              <li>
                <button type="button" class="match" (click)="use(m)">
                  <span class="title">{{ m.title }}
                    @if (m.disambiguation) { <small>({{ m.disambiguation }})</small> }
                  </span>
                  <span class="details">{{ details(m) }}</span>
                  <span class="score" i18n>{{ m.score }} %</span>
                </button>
              </li>
            }
          </ul>
        } @else {
          <p class="hint" i18n>Nichts gefunden. Titel oder Künstler anders schreiben?</p>
        }
      }
      <p class="privacy" i18n>Gesendet werden nur Titel und Künstler, an musicbrainz.org.</p>
    </div>
    <div mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close i18n>Abbrechen</button>
    </div>
  `,
  styles: `
    .query { display: grid; grid-template-columns: 1fr 1fr auto; gap: 8px; align-items: start; padding-top: 8px; }
    .query button { height: 56px; }
    @media (max-width: 600px) { .query { grid-template-columns: 1fr; } }
    ul { list-style: none; margin: 0; padding: 0; }
    .match {
      display: grid; grid-template-columns: 1fr auto; width: 100%; min-height: 56px; padding: 8px 12px; text-align: left;
      border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; background: none; color: inherit;
      font: inherit; cursor: pointer; margin-bottom: 8px;
    }
    .match:hover, .match:focus-visible { background: var(--mat-sys-surface-container-high); }
    .title { font-weight: 500; }
    .details { grid-column: 1; color: var(--mat-sys-on-surface-variant); font-size: 0.875rem; }
    .score { grid-row: 1 / span 2; grid-column: 2; align-self: center; color: var(--mat-sys-on-surface-variant); }
    .busy { display: flex; justify-content: center; padding: 24px; }
    .error { color: var(--mat-sys-error); }
    .hint, .privacy { color: var(--mat-sys-on-surface-variant); }
    .privacy { font-size: 0.8rem; margin-bottom: 0; }
  `,
})
export class MusicBrainzDialog {
  private readonly api = inject(MetadataService);
  readonly data = inject<MusicBrainzDialogData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<MusicBrainzDialog, MetadataSuggestion[]>);
  readonly title = signal(this.data.title);
  readonly artist = signal(this.data.artist ?? '');
  readonly matches = signal<MusicBrainzMatch[] | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly details = matchDetails;

  constructor() {
    if (this.title().trim()) void this.search();
  }

  async search(): Promise<void> {
    if (this.busy() || !this.title().trim()) return;
    await this.run(async () => {
      this.matches.set(await firstValueFrom(this.api.searchMusicBrainz({
        pieceId: this.data.pieceId, title: this.title().trim(), artist: this.artist().trim(),
      })));
    });
  }

  async use(m: MusicBrainzMatch): Promise<void> {
    await this.run(async () => {
      this.ref.close(await firstValueFrom(this.api.useMusicBrainzMatch({ pieceId: this.data.pieceId, recordingId: m.recordingId })));
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (e) {
      this.error.set(e instanceof HttpErrorResponse && e.status === 502
        ? $localize`MusicBrainz ist gerade nicht erreichbar.`
        : $localize`Die Suche ist fehlgeschlagen.`);
    } finally {
      this.busy.set(false);
    }
  }
}
