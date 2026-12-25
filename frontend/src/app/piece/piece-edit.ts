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
import { firstValueFrom } from 'rxjs';
import {
  Access, Facets, FacetsService, Instrument, JobsService, JobStatusEnum, MetadataService, MetadataSuggestion,
  MetadataSuggestionStatusEnum, Piece, PieceInput, PieceType,
  PiecesService, Problem, SheetFile,
} from '../api';
import {
  applyToDraft, autoAppliedSummary, FIELD_LABELS, markAccepted, openSuggestions, percent, SOURCE_LABELS, WEAK,
} from './suggestions';
import { MatDialog } from '@angular/material/dialog';
import { MediaEditor } from '../shared/media-editor';
import { MusicBrainzDialog, MusicBrainzDialogData } from './musicbrainz-dialog';
import { OfflineToggle } from '../shared/offline-toggle';
import { ShareDialog, ShareTarget } from '../shared/share-dialog';
import { Auth } from '../auth/auth';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ChipsField } from '../shared/chips-field';
import { INSTRUMENT_LABELS, TYPE_LABELS } from '../shared/labels';
import { fileUrl, thumbnailUrl } from '../shared/urls';

const KEYS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];

/** Shows the metadata of a piece and lets the user edit it. */
@Component({
  selector: 'app-piece-edit',
  imports: [
    RouterLink, FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatSelectModule, MatSnackBarModule, MatProgressBarModule, MatTooltipModule, ChipsField, OfflineToggle, MediaEditor,
  ],
  templateUrl: './piece-edit.html',
  styleUrl: './piece-edit.scss',
})
export class PieceEdit {
  readonly acceptLabel = (s: MetadataSuggestion) => $localize`${FIELD_LABELS[s.field]}:field: ${s.value}:value: übernehmen`;
  readonly rejectLabel = (s: MetadataSuggestion) => $localize`${FIELD_LABELS[s.field]}:field: ${s.value}:value: verwerfen`;
  private readonly api = inject(PiecesService);
  private readonly facetsApi = inject(FacetsService);
  private readonly metadataApi = inject(MetadataService);
  private readonly jobsApi = inject(JobsService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  /** Route parameter */
  readonly id = input.required<string>();

  readonly piece = signal<Piece | undefined>(undefined);
  private readonly auth = inject(Auth);
  /** Shared with the user to view only (#34) */
  readonly readOnly = computed(() => this.piece()?.access === Access.VIEW);
  /** Only the owner deletes and shares (an older server sends no access: the own piece) */
  readonly isOwner = computed(() => (this.piece()?.access ?? Access.OWNER) === Access.OWNER);
  /** Sharing needs other users, so login */
  readonly canShare = computed(() => !!this.auth.user()?.authEnabled);
  readonly facets = signal<Facets | undefined>(undefined);
  readonly saving = signal(false);
  readonly violations = signal<Record<string, string>>({});
  readonly suggestionList = signal<MetadataSuggestion[]>([]);
  readonly analysing = signal(false);
  readonly showWeak = signal(false);
  /** Suggestions accepted while the form had unsaved changes: confirmed on the server after saving */
  private acceptedLocally: string[] = [];

  readonly fieldLabels = FIELD_LABELS;
  readonly sourceLabels = SOURCE_LABELS;
  readonly percent = percent;
  readonly autoApplied = computed(() => autoAppliedSummary(this.suggestionList()));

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
      return first === last
        ? $localize`S. ${first}:page: von ${f.pageCount}:count:`
        : $localize`S. ${first}:first:–${last}:last: von ${f.pageCount}:count:`;
    }
    return f.pageCount === 1 ? $localize`1 Seite` : $localize`${f.pageCount}:count: Seiten`;
  }

  /** pages of a PDF can be taken into a new piece – by anyone who sees it, the result is their own */
  canExtract(f: SheetFile): boolean {
    const pages = (f.lastPage ?? f.pageCount ?? 1) - (f.firstPage ?? 1) + 1;
    return f.mimeType === 'application/pdf' && pages > 1;
  }

  constructor() {
    effect(() => this.load(this.id()));
    this.facetsApi.getFacets().subscribe((f) => this.facets.set(f));
  }

  /** Suggestions that would still change the form (called from the template: the draft is no signal) */
  openSuggestions(): MetadataSuggestion[] {
    return openSuggestions(this.suggestionList(), this.draft);
  }

  /** The open suggestions to list, and how many weak ones are hidden */
  visibleSuggestions(): { shown: MetadataSuggestion[]; hidden: number } {
    const open = this.openSuggestions();
    const shown = this.showWeak() ? open : open.filter((s) => s.confidence >= WEAK);
    return { shown, hidden: open.length - shown.length };
  }

  private load(id: string): void {
    this.loadSuggestions(id);
    this.api.getPiece({ pieceId: id }).subscribe({
      next: (p) => this.setPiece(p),
      error: (e: HttpErrorResponse) => {
        this.snack.open(e.status === 404 ? $localize`Stück nicht gefunden` : $localize`Fehler beim Laden`, 'OK', { duration: 5000 });
        this.router.navigate(['/']);
      },
    });
  }

  private loadSuggestions(id: string): void {
    this.metadataApi.listMetadataSuggestions({ pieceId: id }).subscribe({
      next: (list) => this.suggestionList.set(list),
      error: () => this.suggestionList.set([]),
    });
  }

  /**
   * One tap: without unsaved changes the server applies it at once; otherwise it goes into the
   * form, so it cannot conflict with the user's own edits, and is confirmed after saving.
   */
  accept(s: MetadataSuggestion, form: NgForm): void {
    const p = this.piece();
    if (!p) return;
    this.suggestionList.update((list) => markAccepted(list, s));
    if (form.dirty) {
      this.draft = applyToDraft(this.draft, s);
      this.acceptedLocally.push(s.id);
      form.form.markAsDirty();
      return;
    }
    this.metadataApi.acceptMetadataSuggestion({ pieceId: p.id, suggestionId: s.id }).subscribe({
      next: (updated) => {
        this.setPiece(updated);
        form.resetForm(this.draft);
      },
      error: () => {
        this.snack.open($localize`Vorschlag konnte nicht übernommen werden`, 'OK', { duration: 5000 });
        this.loadSuggestions(p.id);
      },
    });
  }

  reject(s: MetadataSuggestion): void {
    const p = this.piece();
    if (!p) return;
    this.suggestionList.update((list) => list.map((x) => (x.id === s.id ? { ...x, status: MetadataSuggestionStatusEnum.REJECTED } : x)));
    this.metadataApi.rejectMetadataSuggestion({ pieceId: p.id, suggestionId: s.id }).subscribe({
      error: () => this.loadSuggestions(p.id),
    });
  }

  /** Looks the piece up in MusicBrainz (#24); the picked recording's data becomes suggestions. */
  async share(): Promise<void> {
    const p = this.piece();
    if (!p) return;
    const saved = await firstValueFrom(this.dialog.open<ShareDialog, ShareTarget, boolean>(ShareDialog,
      { data: { kind: 'piece', id: p.id, title: p.title }, maxWidth: '95vw' }).afterClosed());
    if (!saved) return;
    this.api.getPiece({ pieceId: p.id }).subscribe((fresh) => this.piece.update((cur) => (cur ? { ...cur, shared: fresh.shared } : cur)));
    this.snack.open($localize`Freigabe gespeichert`, undefined, { duration: 3000 });
  }

  async lookUpMusicBrainz(): Promise<void> {
    const p = this.piece();
    if (!p) return;
    const before = this.openSuggestions().length;
    const people = this.draft.artists?.length ? this.draft.artists : this.draft.composers;
    const data: MusicBrainzDialogData = { pieceId: p.id, title: this.draft.title ?? '', artist: people?.[0] };
    const result = await firstValueFrom(this.dialog.open<MusicBrainzDialog, MusicBrainzDialogData, MetadataSuggestion[]>(
      MusicBrainzDialog, { data, width: '640px', maxWidth: '95vw' }).afterClosed());
    if (!result) return;
    this.suggestionList.set(result);
    // linked to the recording; the version is unchanged, so the open form can still be saved
    this.api.getPiece({ pieceId: p.id }).subscribe((fresh) => this.piece.update((cur) => (cur ? { ...cur, musicBrainzId: fresh.musicBrainzId } : cur)));
    const added = this.openSuggestions().length - before;
    this.snack.open(added > 0 ? $localize`${added}:count: neue Vorschläge` : $localize`Keine neuen Vorschläge`, undefined, { duration: 3000 });
  }

  musicBrainzUrl(id: string): string {
    return `https://musicbrainz.org/recording/${id}`;
  }

  /** Runs extraction again, e.g. for pieces imported before it existed, and waits for it. */
  async reanalyse(form: NgForm): Promise<void> {
    const p = this.piece();
    if (!p || this.analysing()) return;
    this.analysing.set(true);
    const before = this.openSuggestions().length;
    try {
      let job = await firstValueFrom(this.metadataApi.extractMetadata({ pieceId: p.id }));
      for (let i = 0; i < 60 && (job.status === JobStatusEnum.QUEUED || job.status === JobStatusEnum.RUNNING); i++) {
        await new Promise((r) => setTimeout(r, 500));
        job = await firstValueFrom(this.jobsApi.getJob({ jobId: job.id }));
      }
      if (job.status !== JobStatusEnum.DONE) throw new Error(job.error ?? job.status);
      this.suggestionList.set(await firstValueFrom(this.metadataApi.listMetadataSuggestions({ pieceId: p.id })));
      if (form.pristine) {
        // empty fields may have been filled in
        this.setPiece(await firstValueFrom(this.api.getPiece({ pieceId: p.id })));
        form.resetForm(this.draft);
      }
      const added = this.openSuggestions().length - before;
      this.snack.open(added > 0 ? $localize`${added}:count: neue Vorschläge` : $localize`Keine neuen Vorschläge`, undefined, { duration: 3000 });
    } catch {
      this.snack.open($localize`Analyse fehlgeschlagen`, 'OK', { duration: 5000 });
    } finally {
      this.analysing.set(false);
    }
  }

  private setPiece(p: Piece): void {
    this.piece.set(p);
    const { id, version, files, createdAt, updatedAt, lastPlayedAt, favourite, musicBrainzId, access, ownerName, shared, ...input } = p;
    this.draft = structuredClone(input);
  }

  save(form: NgForm): void {
    const p = this.piece();
    if (!p || form.invalid) return;
    this.saving.set(true);
    this.violations.set({});
    this.api.updatePiece({ pieceId: p.id, ifMatch: `"${p.version}"`, pieceInput: this.clean(this.draft) }).subscribe({
      next: async (updated) => {
        this.setPiece(updated);
        form.resetForm(this.draft);
        await this.confirmAccepted(updated.id, form);
        this.saving.set(false);
        this.snack.open($localize`Gespeichert`, undefined, { duration: 2000 });
      },
      error: (e: HttpErrorResponse) => {
        this.saving.set(false);
        const problem = e.error as Problem | undefined;
        if (e.status === 409) {
          this.snack.open($localize`Das Stück wurde inzwischen geändert – bitte neu laden.`, $localize`Neu laden`, { duration: 10000 })
            .onAction().subscribe(() => this.load(p.id));
        } else if (problem?.violations?.length) {
          this.violations.set(Object.fromEntries(problem.violations.map((v) => [v.field ?? '', v.message ?? ''])));
        } else {
          this.snack.open($localize`Fehler: ${problem?.detail ?? e.message}:detail:`, 'OK', { duration: 8000 });
        }
      },
    });
  }

  /** The values are saved already; this records the decisions (and gets the new version). */
  private async confirmAccepted(pieceId: string, form: NgForm): Promise<void> {
    const ids = this.acceptedLocally;
    this.acceptedLocally = [];
    for (const suggestionId of ids) {
      try {
        this.setPiece(await firstValueFrom(this.metadataApi.acceptMetadataSuggestion({ pieceId, suggestionId })));
      } catch {
        // the value itself is saved; only the decision is lost
      }
    }
    if (ids.length) form.resetForm(this.draft);
  }

  remove(): void {
    const p = this.piece();
    if (!p) return;
    // a snackbar action instead of a blocking confirm() dialog
    this.snack.open($localize`„${p.title}:title:“ wirklich löschen?`, $localize`Löschen`, { duration: 8000 }).onAction().subscribe(() =>
      this.api.deletePiece({ pieceId: p.id }).subscribe(() => {
        this.snack.open($localize`Gelöscht`
, undefined, { duration: 2000 });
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
