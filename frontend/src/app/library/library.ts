import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Subscription } from 'rxjs';
import {
  Facets, FacetsService, ImportItem, ImportService, Instrument, ListPiecesRequestParams,
  PieceSort, PieceSummary, PieceType, PiecesService,
} from '../api';
import { thumbnailUrl } from '../shared/urls';
import { INSTRUMENT_LABELS, SORT_LABELS, TYPE_LABELS } from '../shared/labels';
import { BulkEdit } from './bulk-edit';
import { AddToSetlist } from '../setlists/add-to-setlist';

/** Holding a card this long starts selecting */
const LONG_PRESS_MS = 500;

interface Filters {
  type?: PieceType;
  instrument?: Instrument;
  artist?: string;
  composer?: string;
  genre?: string;
  tag?: string;
  key?: string;
}

const PAGE_SIZE = 48;

@Component({
  selector: 'app-library',
  imports: [
    RouterLink, FormsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressBarModule, MatSelectModule, MatSnackBarModule, BulkEdit, AddToSetlist,
  ],
  host: { '(document:keydown.escape)': 'stopSelecting()' },
  templateUrl: './library.html',
  styleUrl: './library.scss',
})
export class Library {
  readonly editLabel = (title: string) => $localize`${title}:title: bearbeiten`;
  private readonly piecesApi = inject(PiecesService);
  private readonly facetsApi = inject(FacetsService);
  private readonly importApi = inject(ImportService);
  private readonly snack = inject(MatSnackBar);

  readonly typeLabels = TYPE_LABELS;
  readonly instrumentLabels = INSTRUMENT_LABELS;
  readonly sortLabels = SORT_LABELS;
  readonly sorts = Object.keys(SORT_LABELS) as PieceSort[];

  readonly query = signal('');
  private readonly debouncedQuery = signal('');
  readonly filters = signal<Filters>({});
  readonly sort = signal<PieceSort | undefined>(undefined);
  readonly view = signal<'grid' | 'list'>(
    (localStorage.getItem('notenbank.libraryView') as 'grid' | 'list') ?? 'grid');

  readonly items = signal<PieceSummary[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly uploading = signal(false);
  /** Upload progress 0–100 while sending; null once the server is processing the files */
  readonly uploadPercent = signal<number | null>(null);
  readonly dragOver = signal(false);
  readonly facets = signal<Facets | undefined>(undefined);
  readonly hasMore = computed(() => this.items().length < this.total());
  /** Selection mode for bulk editing: tapping selects instead of opening */
  readonly selecting = signal(false);
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly selectedIds = computed(() => [...this.selected()]);
  readonly bulkOpen = signal(false);
  private press?: { id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> };
  private suppressClick = false;

  readonly activeFilterCount = computed(() => Object.values(this.filters()).filter((v) => v).length);

  private page = 0;
  private request?: Subscription;
  private debounce?: ReturnType<typeof setTimeout>;

  constructor() {
    // reload from the first page whenever search, filters or sort change
    effect(() => {
      const params = this.params();
      untracked(() => this.load(params, true));
    });
    effect(() => localStorage.setItem('notenbank.libraryView', this.view()));
    this.loadFacets();
  }

  private readonly params = computed<ListPiecesRequestParams>(() => ({
    q: this.debouncedQuery() || undefined,
    sort: this.sort(),
    ...this.filters(),
    size: PAGE_SIZE,
  }));

  onQuery(value: string): void {
    this.query.set(value);
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.debouncedQuery.set(value.trim()), 250);
  }

  setFilter<K extends keyof Filters>(key: K, value: Filters[K] | undefined): void {
    this.filters.update((f) => ({ ...f, [key]: value || undefined }));
  }

  clearFilters(): void {
    this.filters.set({});
    this.query.set('');
    this.debouncedQuery.set('');
  }

  loadMore(): void {
    this.load(this.params(), false);
  }

  label(labels: Record<string, string>, value: string): string {
    return labels[value] ?? value;
  }

  /** Pieces with a sheet file open in the viewer, others in the editor. */
  startSelecting(): void {
    this.selecting.set(true);
  }

  stopSelecting(): void {
    if (this.bulkOpen()) {
      this.bulkOpen.set(false);
      return;
    }
    this.selecting.set(false);
    this.selected.set(new Set());
  }

  isSelected(p: PieceSummary): boolean {
    return this.selected().has(p.id);
  }

  toggleSelected(id: string): void {
    this.selected.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  selectAll(): void {
    this.selected.set(new Set(this.items().map((p) => p.id)));
  }

  /** In selection mode the card is no link: Enter and Space select it */
  onCardKey(event: Event, p: PieceSummary): void {
    if (!this.selecting()) return;
    event.preventDefault();
    this.toggleSelected(p.id);
  }

  /**
   * In selection mode a tap selects (the link is switched off then, RouterLink ignores
   * preventDefault); the click ending the long press that started it must not toggle again.
   */
  onCardClick(event: MouseEvent, p: PieceSummary): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      event.preventDefault();
      return;
    }
    if (this.selecting()) {
      event.preventDefault();
      this.toggleSelected(p.id);
    }
  }

  onCardDown(event: PointerEvent, p: PieceSummary): void {
    if (!event.isPrimary || event.pointerType === 'mouse' || this.selecting()) return;
    this.cancelPress();
    this.press = { id: p.id, x: event.clientX, y: event.clientY, timer: setTimeout(() => this.longPress(p), LONG_PRESS_MS) };
  }

  /**
   * Android fires contextmenu (the link menu) on a long press, about when the timer would:
   * during a touch press it starts selecting instead. A right click with the mouse is left alone.
   */
  onCardContext(event: MouseEvent, p: PieceSummary): void {
    if (this.press?.id === p.id) {
      event.preventDefault();
      this.longPress(p);
    } else if (this.selecting()) {
      event.preventDefault();
    }
  }

  private longPress(p: PieceSummary): void {
    this.cancelPress();
    this.suppressClick = true;
    this.selecting.set(true);
    this.toggleSelected(p.id);
  }

  onCardMove(event: PointerEvent): void {
    if (this.press && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > 10) this.cancelPress();
  }

  cancelPress(): void {
    if (this.press) clearTimeout(this.press.timer);
    this.press = undefined;
  }

  bulkDone(updated: number): void {
    this.bulkOpen.set(false);
    this.stopSelecting();
    this.snack.open(updated === 1 ? $localize`1 Stück geändert` : $localize`${updated}:count: Stücke geändert`, undefined, { duration: 3000 });
    this.load(this.params(), true);
    this.loadFacets();
  }

  open(p: PieceSummary): string[] {
    if (p.type === PieceType.CHORD_SHEET) return ['/pieces', p.id, 'chords'];
    return p.firstFileId ? ['/pieces', p.id, 'play'] : ['/pieces', p.id];
  }

  thumb(p: PieceSummary): string | undefined {
    return p.firstFileId ? thumbnailUrl(p.id, p.firstFileId) : undefined;
  }

  people(p: PieceSummary): string {
    return [...(p.artists ?? []), ...(p.composers ?? [])].join(', ');
  }

  private load(params: ListPiecesRequestParams, reset: boolean): void {
    this.request?.unsubscribe();
    if (reset) this.page = 0;
    this.loading.set(true);
    this.request = this.piecesApi.listPieces({ ...params, page: this.page }).subscribe({
      next: (res) => {
        this.items.update((items) => (reset ? res.items : [...items, ...res.items]));
        this.total.set(res.totalItems);
        this.page++;
        this.loading.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.loading.set(false);
        this.error(e);
      },
    });
  }

  private loadFacets(): void {
    this.facetsApi.getFacets().subscribe((f) => this.facets.set(f));
  }

  // ---- upload --------------------------------------------------------------

  onFilesSelected(input: HTMLInputElement): void {
    if (input.files?.length) this.upload(Array.from(input.files));
    input.value = '';
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length) this.upload(files);
  }

  onDragOver(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      this.dragOver.set(true);
    }
  }

  private upload(files: File[]): void {
    this.uploading.set(true);
    this.uploadPercent.set(0);
    this.importApi.importFiles({ files }, 'events', true).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress) {
          const percent = event.total ? Math.round((100 * event.loaded) / event.total) : 0;
          // at 100 % the server still extracts thumbnails: show it as busy
          this.uploadPercent.set(percent < 100 ? percent : null);
        } else if (event.type === HttpEventType.Response && event.body) {
          this.uploading.set(false);
          this.uploadPercent.set(null);
          this.snack.open(this.summary(event.body.items), 'OK', { duration: 6000 });
          this.load(this.params(), true);
          this.loadFacets();
        }
      },
      error: (e: HttpErrorResponse) => {
        this.uploading.set(false);
        this.uploadPercent.set(null);
        this.error(e);
      },
    });
  }

  private summary(items: ImportItem[]): string {
    const count = (s: string) => items.filter((i) => i.status === s).length;
    const parts = [$localize`${count('CREATED')}:count: importiert`];
    if (count('DUPLICATE')) parts.push($localize`${count('DUPLICATE')}:count: bereits vorhanden`);
    if (count('REJECTED')) parts.push($localize`${count('REJECTED')}:count: abgelehnt (nur PDF, PNG, JPEG)`);
    return parts.join(', ');
  }

  private error(e: HttpErrorResponse): void {
    const detail = e.error?.detail ?? e.message;
    this.snack.open($localize`Fehler: ${detail}:detail:`, 'OK', { duration: 8000 });

  }
}
