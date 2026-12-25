import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { ChordSheetsService, Instrument, Piece, PieceType, PiecesService, Problem } from '../api';
import { parseChordPro } from './chordpro';
import { convertToChordPro } from './convert';
import { SongView } from './song-view';

export const CHORD_FILE_TYPES = '.txt,.cho,.chordpro,.chopro,.crd,.pro,text/plain';

/**
 * Paste or upload a song – "chords over lyrics" text is converted to ChordPro – with a live
 * preview. Without a route id a new piece is created.
 */
@Component({
  selector: 'app-chord-editor',
  imports: [
    RouterLink, FormsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressBarModule, MatSnackBarModule, SongView,
  ],
  templateUrl: './chord-editor.html',
  styleUrl: './chord-editor.scss',
})
export class ChordEditor {
  private readonly piecesApi = inject(PiecesService);
  private readonly sheetsApi = inject(ChordSheetsService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  /** Route parameter; absent for a new song */
  readonly id = input<string>();

  readonly piece = signal<Piece | undefined>(undefined);
  readonly text = signal('');
  readonly title = signal('');
  readonly artist = signal('');
  readonly saving = signal(false);
  readonly loading = signal(false);
  readonly tab = signal<'preview' | 'chordpro'>('preview');
  readonly accept = CHORD_FILE_TYPES;

  readonly conversion = computed(() => convertToChordPro(this.text()));
  readonly song = computed(() => parseChordPro(this.conversion().chordPro));
  readonly isNew = computed(() => !this.id());
  readonly canSave = computed(() => !!this.text().trim() && (!this.isNew() || !!this.title().trim()) && !this.saving());

  /** title and artist from the song text, as long as the user has not typed their own */
  private titleTouched = false;
  private artistTouched = false;

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) this.load(id);
    });
    effect(() => {
      const meta = this.conversion().meta;
      if (!this.titleTouched && meta['title']) this.title.set(meta['title']);
      if (!this.artistTouched && meta['artist']) this.artist.set(meta['artist']);
    });
  }

  private load(id: string): void {
    this.loading.set(true);
    this.piecesApi.getPiece({ pieceId: id }).subscribe((p) => this.piece.set(p));
    this.sheetsApi.getChordSheet({ pieceId: id }).subscribe({
      next: (s) => {
        this.text.set(s.source);
        this.loading.set(false);
      },
      error: () => this.loading.set(false), // no text yet
    });
  }

  setTitle(value: string): void {
    this.titleTouched = true;
    this.title.set(value);
  }

  setArtist(value: string): void {
    this.artistTouched = true;
    this.artist.set(value);
  }

  async openFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 200_000) {
      this.snack.open($localize`Die Datei ist zu groß für ein Lied`, 'OK', { duration: 5000 });
      return;
    }
    this.text.set(await file.text());
    if (!this.titleTouched && !this.conversion().meta['title']) {
      this.title.set(file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim());
    }
  }

  async save(): Promise<void> {
    if (!this.canSave()) return;
    this.saving.set(true);
    const { chordPro, meta } = this.conversion();
    try {
      let pieceId: string | undefined = this.id();
      if (!pieceId) {
        const created = await firstValueFrom(this.piecesApi.createPiece({
          pieceInput: {
            title: this.title().trim(),
            type: PieceType.CHORD_SHEET,
            instruments: [Instrument.GUITAR],
            artists: this.artist().trim() ? [this.artist().trim()] : [],
            key: meta['key']?.trim() || undefined,
            tempo: Number(meta['tempo']) || undefined,
            timeSignature: /^\d{1,2}\/\d{1,2}$/.test(meta['time'] ?? '') ? meta['time'] : undefined,
          },
        }));
        pieceId = created.id;
      }
      const id: string = pieceId;
      await firstValueFrom(this.sheetsApi.saveChordSheet({ pieceId: id, chordSheetInput: { source: chordPro } }));
      this.snack.open($localize`Gespeichert`, undefined, { duration: 2000 });
      void this.router.navigate(['/pieces', id, 'chords']);
    } catch (e) {
      this.saving.set(false);
      const problem = (e as HttpErrorResponse).error as Problem | undefined;
      this.snack.open($localize`Fehler: ${problem?.detail ?? (e as Error).message}:detail:`,
 'OK', { duration: 8000 });
    }
  }
}
