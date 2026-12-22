import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule, NgForm } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Facets, FacetsService, Instrument, Piece, PieceInput, PieceType, PiecesService, Problem, SheetFile } from '../api';
import { ChipsField } from '../shared/chips-field';
import { INSTRUMENT_LABELS, TYPE_LABELS } from '../shared/labels';
import { fileUrl, thumbnailUrl } from '../shared/urls';

const KEYS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];

/** Shows the metadata of a piece and lets the user edit it. */
@Component({
  selector: 'app-piece-edit',
  imports: [
    RouterLink, FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatSelectModule, MatSnackBarModule, MatProgressBarModule, ChipsField,
  ],
  templateUrl: './piece-edit.html',
  styleUrl: './piece-edit.scss',
})
export class PieceEdit {
  private readonly api = inject(PiecesService);
  private readonly facetsApi = inject(FacetsService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  /** Route parameter */
  readonly id = input.required<string>();

  readonly piece = signal<Piece | undefined>(undefined);
  readonly facets = signal<Facets | undefined>(undefined);
  readonly saving = signal(false);
  readonly violations = signal<Record<string, string>>({});

  /** Mutable copy edited by the form */
  draft: PieceInput = { title: '' };

  readonly typeLabels = TYPE_LABELS;
  readonly instrumentLabels = INSTRUMENT_LABELS;
  readonly types = Object.keys(TYPE_LABELS) as PieceType[];
  readonly instruments = Object.keys(INSTRUMENT_LABELS) as Instrument[];
  readonly keys = [...KEYS, ...KEYS.map((k) => k + 'm')];
  readonly suggestions = computed(() => {
    const f = this.facets();
    const people = [...(f?.artists ?? []), ...(f?.composers ?? [])].map((v) => v.value);
    return {
      people: [...new Set(people)].sort(),
      genres: (f?.genres ?? []).map((v) => v.value),
      tags: (f?.tags ?? []).map((v) => v.value),
    };
  });

  readonly fileUrl = fileUrl;
  readonly thumbnailUrl = thumbnailUrl;

  /** Pages the file shows in this piece, e.g. "3 Seiten" or "S. 12–14 von 240". */
  pagesLabel(f: SheetFile): string {
    if (f.firstPage || f.lastPage) {
      const first = f.firstPage ?? 1;
      const last = f.lastPage ?? f.pageCount ?? first;
      return `${first === last ? 'S. ' + first : 'S. ' + first + '–' + last} von ${f.pageCount}`;
    }
    return `${f.pageCount} ${f.pageCount === 1 ? 'Seite' : 'Seiten'}`;
  }

  canSplit(f: SheetFile): boolean {
    const pages = (f.lastPage ?? f.pageCount ?? 1) - (f.firstPage ?? 1) + 1;
    return f.mimeType === 'application/pdf' && pages > 1;
  }

  constructor() {
    effect(() => this.load(this.id()));
    this.facetsApi.getFacets().subscribe((f) => this.facets.set(f));
  }

  private load(id: string): void {
    this.api.getPiece({ pieceId: id }).subscribe({
      next: (p) => this.setPiece(p),
      error: (e: HttpErrorResponse) => {
        this.snack.open(e.status === 404 ? 'Stück nicht gefunden' : 'Fehler beim Laden', 'OK', { duration: 5000 });
        this.router.navigate(['/']);
      },
    });
  }

  private setPiece(p: Piece): void {
    this.piece.set(p);
    const { id, version, files, createdAt, updatedAt, lastPlayedAt, ...input } = p;
    this.draft = structuredClone(input);
  }

  save(form: NgForm): void {
    const p = this.piece();
    if (!p || form.invalid) return;
    this.saving.set(true);
    this.violations.set({});
    this.api.updatePiece({ pieceId: p.id, ifMatch: `"${p.version}"`, pieceInput: this.clean(this.draft) }).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.setPiece(updated);
        form.resetForm(this.draft);
        this.snack.open('Gespeichert', undefined, { duration: 2000 });
      },
      error: (e: HttpErrorResponse) => {
        this.saving.set(false);
        const problem = e.error as Problem | undefined;
        if (e.status === 409) {
          this.snack.open('Das Stück wurde inzwischen geändert – bitte neu laden.', 'Neu laden', { duration: 10000 })
            .onAction().subscribe(() => this.load(p.id));
        } else if (problem?.violations?.length) {
          this.violations.set(Object.fromEntries(problem.violations.map((v) => [v.field ?? '', v.message ?? ''])));
        } else {
          this.snack.open(`Fehler: ${problem?.detail ?? e.message}`, 'OK', { duration: 8000 });
        }
      },
    });
  }

  remove(): void {
    const p = this.piece();
    if (!p) return;
    // a snackbar action instead of a blocking confirm() dialog
    this.snack.open(`„${p.title}“ wirklich löschen?`, 'Löschen', { duration: 8000 }).onAction().subscribe(() =>
      this.api.deletePiece({ pieceId: p.id }).subscribe(() => {
        this.snack.open('Gelöscht', undefined, { duration: 2000 });
        this.router.navigate(['/']);
      }),
    );
  }

  /** Empty strings → undefined, numbers from inputs as numbers. */
  private clean(d: PieceInput): PieceInput {
    const num = (v: unknown) => (v === '' || v === null || v === undefined ? undefined : Number(v));
    const str = (v: string | undefined) => (v?.trim() ? v.trim() : undefined);
    return {
      ...d,
      title: d.title.trim(),
      subtitle: str(d.subtitle),
      key: str(d.key),
      timeSignature: str(d.timeSignature),
      language: str(d.language),
      source: str(d.source),
      notes: str(d.notes),
      year: num(d.year),
      tempo: num(d.tempo),
      difficulty: num(d.difficulty),
      rating: num(d.rating),
    };
  }
}
