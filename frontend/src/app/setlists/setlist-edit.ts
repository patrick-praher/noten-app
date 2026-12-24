import { OfflineToggle } from '../shared/offline-toggle';
import { OfflineStore } from '../shared/offline';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDragPlaceholder, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatAutocomplete, MatAutocompleteSelectedEvent, MatAutocompleteTrigger, MatOption } from '@angular/material/autocomplete';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField, MatLabel, MatPrefix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, firstValueFrom, Subject, switchMap } from 'rxjs';
import { PiecesService } from '../api/api/pieces.service';
import { SetlistsService } from '../api/api/setlists.service';
import { PieceSummary } from '../api/model/pieceSummary';
import { PieceType } from '../api/model/pieceType';
import { Setlist } from '../api/model/setlist';
import { Access } from '../api/model/access';
import { Auth } from '../auth/auth';
import { MatDialog } from '@angular/material/dialog';
import { ShareDialog, ShareTarget } from '../shared/share-dialog';
import { SetlistInput } from '../api/model/setlistInput';
import { formatDay } from './dates';
import { SetlistPlay } from './setlist-play';

/** What PUT needs: the whole setlist, entries by id so their notes stay attached. */
export function toInput(s: Setlist): SetlistInput {
  return {
    name: s.name,
    date: s.date || undefined,
    entries: s.entries.map((e) => ({ id: e.id, pieceId: e.piece.id, notes: e.notes || undefined })),
  };
}

/**
 * One setlist: rename, date, reorder by dragging the handle (touch and mouse), notes per entry,
 * add pieces by search, remove, and play from any entry. Every change is saved at once.
 */
@Component({
  selector: 'app-setlist-edit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule, RouterLink, CdkDropList, CdkDrag, CdkDragHandle, CdkDragPlaceholder,
    MatAutocomplete, MatAutocompleteTrigger, MatOption, MatButton, MatIconButton, MatFormField, MatLabel, MatPrefix,
    MatIcon, MatInput, MatMenu, MatMenuItem, MatMenuTrigger, MatProgressBar, OfflineToggle,
  ],
  templateUrl: './setlist-edit.html',
  styleUrl: './setlist-edit.scss',
})
export class SetlistEdit {
  readonly playFromLabel = (title: string) => $localize`${title}:title: spielen (ab hier)`;
  readonly noteLabel = (title: string) => $localize`Notiz zu ${title}:title:`;
  readonly actionsLabel = (title: string) => $localize`Aktionen für ${title}:title:`;
  private readonly api = inject(SetlistsService);
  private readonly pieces = inject(PiecesService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly play = inject(SetlistPlay);
  private readonly offline = inject(OfflineStore);

  /** Route parameter */
  readonly id = input.required<string>();

  readonly setlist = signal<Setlist | undefined>(undefined);
  private readonly auth = inject(Auth);
  private readonly dialog = inject(MatDialog);
  /** Shared with the user to view only (#34) */
  readonly readOnly = computed(() => this.setlist()?.access === Access.VIEW);
  readonly isOwner = computed(() => (this.setlist()?.access ?? Access.OWNER) === Access.OWNER);
  readonly canShare = computed(() => !!this.auth.user()?.authEnabled);

  async share(): Promise<void> {
    const s = this.setlist();
    if (!s) return;
    const saved = await firstValueFrom(this.dialog.open<ShareDialog, ShareTarget, boolean>(ShareDialog,
      { data: { kind: 'setlist', id: s.id, title: s.name }, maxWidth: '95vw' }).afterClosed());
    if (!saved) return;
    this.api.getSetlist({ setlistId: s.id }).subscribe((fresh) => this.setlist.update((cur) => (cur ? { ...cur, shared: fresh.shared } : cur)));
  }
  readonly saving = signal(false);
  readonly search = signal('');
  readonly results = signal<PieceSummary[]>([]);
  readonly chordSheet = PieceType.CHORD_SHEET;
  readonly dayLabel = computed(() => formatDay(this.setlist()?.date));

  private readonly queries = new Subject<string>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.load(id));
    });
    this.queries.pipe(
      debounceTime(200),
      distinctUntilChanged(),
      switchMap((q) => this.pieces.listPieces({ q: q || undefined, size: 12 })),
    ).subscribe((page) => this.results.set(page.items));
  }

  private load(id: string): void {
    this.api.getSetlist({ setlistId: id }).subscribe({
      next: (s) => this.setlist.set(s),
      error: (e: HttpErrorResponse) => {
        this.snack.open(e.status === 404 ? $localize`Diese Setlist gibt es nicht (mehr)` : $localize`Die Setlist konnte nicht geladen werden`,
          'OK', { duration: 5000 });
        void this.router.navigate(['/setlists']);
      },
    });
  }

  // ---- editing: change locally, then save in order --------------------------------------

  rename(name: string): void {
    const trimmed = name.trim();
    if (!trimmed || trimmed === this.setlist()?.name) return;
    this.change((s) => ({ ...s, name: trimmed }));
  }

  setDate(date: string): void {
    this.change((s) => ({ ...s, date: date || undefined }));
  }

  setNotes(index: number, notes: string): void {
    this.change((s) => ({ ...s, entries: s.entries.map((e, i) => (i === index ? { ...e, notes: notes.trim() || undefined } : e)) }));
  }

  drop(event: CdkDragDrop<unknown>): void {
    if (event.previousIndex === event.currentIndex) return;
    this.change((s) => {
      const entries = [...s.entries];
      moveItemInArray(entries, event.previousIndex, event.currentIndex);
      return { ...s, entries };
    });
  }

  /** Moves with the keyboard or the menu: one place up or down */
  move(index: number, delta: -1 | 1): void {
    const target = index + delta;
    const s = this.setlist();
    if (!s || target < 0 || target >= s.entries.length) return;
    this.change((cur) => {
      const entries = [...cur.entries];
      moveItemInArray(entries, index, target);
      return { ...cur, entries };
    });
  }

  remove(index: number): void {
    const s = this.setlist();
    const removed = s?.entries[index];
    if (!s || !removed) return;
    this.change((cur) => ({ ...cur, entries: cur.entries.filter((_, i) => i !== index) }));
    this.snack.open($localize`„${removed.piece.title}:title:“ entfernt`, $localize`Rückgängig`, { duration: 5000 }).onAction().subscribe(() =>
      this.change((cur) => {
        const entries = [...cur.entries];
        entries.splice(Math.min(index, entries.length), 0, removed);
        return { ...cur, entries };
      }));
  }

  private change(edit: (s: Setlist) => Setlist): void {
    const s = this.setlist();
    if (!s) return;
    this.setlist.set(edit(s));
    this.enqueue(async () => {
      const current = this.setlist()!;
      const saved = await firstValueFrom(this.api.updateSetlist({
        setlistId: current.id, ifMatch: `"${current.version}"`, setlistInput: toInput(current),
      }));
      // later local changes may be waiting in the queue: only take over the new version
      this.setlist.update((cur) => (cur ? { ...cur, version: saved.version, updatedAt: saved.updatedAt } : cur));
    });
  }

  // ---- adding pieces ---------------------------------------------------------------------

  /** Typed text; choosing an option also writes the piece object here, which is not a search */
  onSearch(text: string | PieceSummary): void {
    if (typeof text !== 'string') return;
    this.search.set(text);
    this.queries.next(text.trim());
  }

  searchOpened(): void {
    this.queries.next(this.search().trim());
  }

  /** "Artist, Composer · G" – only the parts that exist */
  byline(p: PieceSummary): string {
    const people = [...(p.artists ?? []), ...(p.composers ?? [])].join(', ');
    return [people, p.key].filter(Boolean).join(' · ');
  }

  pieceLabel(p: PieceSummary | string | null): string {
    return typeof p === 'string' ? p : '';
  }

  add(event: MatAutocompleteSelectedEvent): void {
    const piece = event.option.value as PieceSummary;
    this.search.set('');
    const id = this.setlist()?.id;
    if (!id) return;
    this.enqueue(async () => {
      const saved = await firstValueFrom(this.api.appendToSetlist({ setlistId: id, setlistAppend: { pieceIds: [piece.id] } }));
      this.setlist.set(saved);
      // a setlist kept offline gets the new piece too
      if (this.offline.isSetlistPinned(id)) void this.offline.pinSetlist(saved).catch(() => undefined);
    });
  }

  private enqueue(task: () => Promise<void>): void {
    this.saving.set(true);
    this.queue = this.queue.then(task).catch((e: unknown) => this.failed(e)).finally(() => this.saving.set(false));
  }

  private failed(e: unknown): void {
    const conflict = e instanceof HttpErrorResponse && e.status === 409;
    this.snack.open(conflict ? $localize`Die Setlist wurde anderswo geändert – neu geladen` : $localize`Änderung nicht gespeichert – neu geladen`,
      'OK', { duration: 5000 });
    this.load(this.id());
  }

  // ---- playing and deleting --------------------------------------------------------------

  async start(index = 0): Promise<void> {
    await this.queue;
    const s = this.setlist();
    if (s?.entries.length) this.play.start(s, index);
  }

  async delete(): Promise<void> {
    await this.queue;
    const s = this.setlist();
    if (!s) return;
    await firstValueFrom(this.api.deleteSetlist({ setlistId: s.id }));
    this.play.forget();
    void this.router.navigate(['/setlists']);
    this.snack.open($localize`„${s.name}:name:“ gelöscht`, $localize`Rückgängig`,
 { duration: 8000 }).onAction().subscribe(async () => {
      const restored = await firstValueFrom(this.api.createSetlist({ setlistInput: { ...toInput(s), entries: toInput(s).entries!.map(({ pieceId, notes }) => ({ pieceId, notes })) } }));
      void this.router.navigate(['/setlists', restored.id]);
    });
  }
}
