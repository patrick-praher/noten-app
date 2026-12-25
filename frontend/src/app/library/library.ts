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
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom, Subscription } from 'rxjs';
import {
  Collection, CollectionFilter, CollectionsService, Facets, FacetsService, ImportItem, ImportService, Instrument,
  ListPiecesRequestParams, PieceSort, PieceSummary, PieceType, PiecesService,
} from '../api';
import { NameDialog, NameDialogData } from '../shared/name-dialog';
import { OfflineStore, unreachable } from '../shared/offline';
import { normalizeFilter, sameFilter } from './collections';
import { thumbnailUrl } from '../shared/urls';
import { INSTRUMENT_LABELS, SORT_LABELS, TYPE_LABELS } from '../shared/labels';
import { Auth } from '../auth/auth';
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
  favourite?: boolean;
  played?: boolean;
  /** only pieces others share with the user (#34) */
  shared?: boolean;
}

/** How many recently played pieces the library shows on top */
const RECENT = 12;

const PAGE_SIZE = 48;

@Component({
  selector: 'app-library',
  imports: [
    RouterLink, FormsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressBarModule, MatSelectModule, MatSnackBarModule, MatMenuModule, BulkEdit, AddToSetlist,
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
  private readonly collectionsApi = inject(CollectionsService);
  private readonly dialog = inject(MatDialog);
  readonly offline = inject(OfflineStore);
  readonly auth = inject(Auth);
  /** the pieces kept on this device (#28); switched on by itself when the server cannot be reached */
  readonly offlineOnly = signal(false);
  readonly unreachable = signal(false);
  readonly shown = computed(() => {
    if (!this.offlineOnly()) return this.items();
    const q = this.query().trim().toLowerCase();
    return this.offline.pieces().filter((p) => !q
      || [p.title, ...(p.artists ?? []), ...(p.composers ?? [])].some((t) => t.toLowerCase().includes(q)));
  });
  readonly shownTotal = computed(() => (this.offlineOnly() ? this.shown().length : this.total()));
  readonly favouriteLabel = (p: PieceSummary) => p.favourite ? $localize`${p.title}:title: aus den Favoriten entfernen` : $localize`${p.title}:title: zu den Favoriten`;
  readonly collectionMenuLabel = (name: string) => $localize`Sammlung ${name}:name: bearbeiten`;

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
  /** set fields behind the phone's filter button (sorting counts too) */
  readonly fieldFilterCount = computed(() => {
    const f = this.filters();
    return [f.type, f.instrument, f.artist, f.composer, f.genre, this.sort()].filter((v) => v).length;
  });
  readonly searching = computed(() => this.activeFilterCount() > 0 || !!this.query().trim());

  /** saved searches (#36) */
  readonly collections = signal<Collection[]>([]);
  readonly currentFilter = computed<CollectionFilter>(() => normalizeFilter({
    q: this.debouncedQuery() || undefined, ...this.filters(), sort: this.sort(),
  }));
  /** the saved search that is shown now */
  readonly activeCollection = computed(() => this.collections().find((c) => sameFilter(c.filter, this.currentFilter())));
  readonly recent = signal<PieceSummary[]>([]);
  /** phones: the filter fields are folded away behind a button */
  readonly filtersOpen = signal(false);
  readonly showRecent = computed(() => !this.searching() && !this.sort() && !this.selecting() && !this.offlineOnly()
    && this.recent().length > 0);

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
    this.loadCollections();
    this.loadRecent();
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

  // ---- favourites, recently played, saved searches (#36) ------------------------

  toggleFavouriteFilter(): void {
    this.setFilter('favourite', !this.filters().favourite);
  }

  toggleSharedFilter(): void {
    this.setFilter('shared', !this.filters().shared);
  }

  /** Marks pieces others share with the user, and own pieces that are shared (#34) */
  sharingLabel(p: PieceSummary): string | null {
    if (p.ownerName) return this.sharedBy(p.ownerName);
    return p.shared ? $localize`Geteilt` : null;
  }

  sharedBy(name: string): string {
    return $localize`Geteilt von ${name}:name:`;
  }

  /** Pieces played at least once, the last one first */
  toggleRecentlyPlayed(): void {
    const on = !this.filters().played;
    this.setFilter('played', on);
    this.sort.set(on ? PieceSort.LAST_PLAYED : undefined);
  }

  /** Shows the saved search; tapped again it is left. */
  applyCollection(c: Collection): void {
    if (this.activeCollection()?.id === c.id) {
      this.clearFilters();
      this.sort.set(undefined);
      return;
    }
    const { q, sort, ...filters } = normalizeFilter(c.filter);
    this.filters.set(filters as Filters);
    this.query.set(q ?? '');
    this.debouncedQuery.set(q ?? '');
    this.sort.set(sort);
  }

  async saveCollection(): Promise<void> {
    const name = await this.askName({ title: $localize`Suche speichern`, action: $localize`Speichern`, name: this.query().trim(),
      placeholder: $localize`z. B. Advent, Hochzeit, Gitarre leicht` });
    if (!name) return;
    try {
      const c = await firstValueFrom(this.collectionsApi.createCollection({ collectionInput: { name, filter: this.currentFilter() } }));
      this.collections.update((list) => sortByName([...list, c]));
      this.snack.open($localize`Als Sammlung „${name}:name:“ gespeichert`, undefined, { duration: 3000 });
    } catch (e) {
      this.error(e as HttpErrorResponse);
    }
  }

  async renameCollection(c: Collection): Promise<void> {
    const name = await this.askName({ title: $localize`Sammlung umbenennen`, action: $localize`Umbenennen`, name: c.name });
    if (!name || name === c.name) return;
    this.updateCollection(c, { name, filter: c.filter });
  }

  /** Saves what is shown now (after changing filters) into the collection */
  overwriteCollection(c: Collection): void {
    this.updateCollection(c, { name: c.name, filter: this.currentFilter() });
  }

  deleteCollection(c: Collection): void {
    this.collectionsApi.deleteCollection({ collectionId: c.id }).subscribe({
      next: () => {
        this.collections.update((list) => list.filter((x) => x.id !== c.id));
        this.snack.open($localize`Sammlung „${c.name}:name:“ gelöscht`, $localize`Rückgängig`, { duration: 6000 }).onAction()
          .subscribe(() => this.collectionsApi.createCollection({ collectionInput: { name: c.name, filter: c.filter } })
            .subscribe((back) => this.collections.update((list) => sortByName([...list, back]))));
      },
      error: (e: HttpErrorResponse) => this.error(e),
    });
  }

  toggleFavourite(event: Event, p: PieceSummary): void {
    event.preventDefault();
    event.stopPropagation();
    const favourite = !p.favourite;
    const flip = (list: PieceSummary[]) => list.map((x) => (x.id === p.id ? { ...x, favourite } : x));
    this.items.update(flip);
    this.recent.update(flip);
    const call = favourite ? this.piecesApi.addFavourite({ pieceId: p.id }) : this.piecesApi.removeFavourite({ pieceId: p.id });
    call.subscribe({
      error: (e: HttpErrorResponse) => {
        const back = (list: PieceSummary[]) => list.map((x) => (x.id === p.id ? { ...x, favourite: !favourite } : x));
        this.items.update(back);
        this.recent.update(back);
        this.error(e);
      },
    });
  }

  private updateCollection(c: Collection, input: { name: string; filter: CollectionFilter }): void {
    this.collectionsApi.updateCollection({ collectionId: c.id, collectionInput: input }).subscribe({
      next: (saved) => this.collections.update((list) => sortByName(list.map((x) => (x.id === saved.id ? saved : x)))),
      error: (e: HttpErrorResponse) => this.error(e),
    });
  }

  private askName(data: NameDialogData): Promise<string | undefined> {
    return firstValueFrom(this.dialog.open<NameDialog, NameDialogData, string>(NameDialog, { data }).afterClosed());
  }

  private loadCollections(): void {
    this.collectionsApi.listCollections().subscribe({ next: (list) => this.collections.set(list), error: () => undefined });
  }

  private loadRecent(): void {
    this.piecesApi.listPieces({ played: true, sort: PieceSort.LAST_PLAYED, size: RECENT })
      .subscribe({ next: (page) => this.recent.set(page.items), error: () => undefined });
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
    this.selected.set(new Set(this.shown().map((p) => p.id)));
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
        if (this.unreachable()) {
          this.unreachable.set(false);
          this.offlineOnly.set(false);
        }
        this.total.set(res.totalItems);
        this.page++;
        this.loading.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.loading.set(false);
        if (unreachable(e)) {
          // no connection: show what is kept on this device
          this.unreachable.set(true);
          this.offlineOnly.set(true);
          return;
        }
        this.error(e);
      },
    });
  }

  toggleOfflineOnly(): void {
    this.offlineOnly.update((v) => !v);
  }

  private loadFacets(): void {
    this.facetsApi.getFacets().subscribe({ next: (f) => this.facets.set(f), error: () => undefined });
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

  private error(e: HttpErrorResponse | Error): void {
    const detail = (e instanceof HttpErrorResponse ? e.error?.detail : undefined) ?? e.message;
    this.snack.open($localize`Fehler: ${detail}:detail:`, 'OK', { duration: 8000 });

  }
}

function sortByName(list: Collection[]): Collection[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}
