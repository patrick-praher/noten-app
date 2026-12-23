import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SetlistsService } from '../api/api/setlists.service';
import { PieceSummary } from '../api/model/pieceSummary';
import { PieceType } from '../api/model/pieceType';
import { Setlist } from '../api/model/setlist';

/** Where a piece is played: the chord viewer for chord sheets, the sheet viewer otherwise. */
export function playRoute(piece: Pick<PieceSummary, 'id' | 'type'>): string[] {
  return piece.type === PieceType.CHORD_SHEET ? ['/pieces', piece.id, 'chords'] : ['/pieces', piece.id, 'play'];
}

/** Query parameters that keep a viewer in a setlist; at=end opens the piece at its end (going back). */
export function playParams(setlistId: string, entry: number, atEnd = false): Record<string, string> {
  return atEnd ? { setlist: setlistId, entry: String(entry), at: 'end' } : { setlist: setlistId, entry: String(entry) };
}

/**
 * Playing a setlist: the viewers get ?setlist=…&entry=n and report it here. The pedal at the end
 * of a piece continues with the next one, at its start with the previous one (from its end).
 */
@Injectable({ providedIn: 'root' })
export class SetlistPlay {
  private readonly api = inject(SetlistsService);
  private readonly router = inject(Router);

  readonly setlist = signal<Setlist | null>(null);
  readonly index = signal(0);

  readonly active = computed(() => !!this.setlist()?.entries.length);
  readonly entries = computed(() => this.setlist()?.entries ?? []);
  readonly previous = computed(() => this.entries()[this.index() - 1]?.piece);
  readonly next = computed(() => this.entries()[this.index() + 1]?.piece);
  readonly notes = computed(() => this.entries()[this.index()]?.notes);
  readonly position = computed(() => `${this.index() + 1}/${this.entries().length}`);

  /** Called by the viewers with their query parameters; loads the setlist when it changes. */
  async sync(setlistId: string | undefined, entry: string | undefined): Promise<void> {
    if (!setlistId) {
      this.setlist.set(null);
      return;
    }
    this.index.set(Math.max(0, Number(entry) || 0));
    if (this.setlist()?.id === setlistId) return;
    try {
      this.setlist.set(await firstValueFrom(this.api.getSetlist({ setlistId })));
    } catch {
      this.setlist.set(null); // deleted or not ours: the piece is still shown
    }
  }

  /** Reloads after the setlist was edited, so play mode sees the new order. */
  forget(): void {
    this.setlist.set(null);
  }

  /** Opens the neighbouring piece; false when there is none. */
  go(direction: 1 | -1): boolean {
    const list = this.setlist();
    const target = this.index() + direction;
    const entry = list?.entries[target];
    if (!list || !entry) return false;
    void this.router.navigate(playRoute(entry.piece), { queryParams: playParams(list.id, target, direction < 0) });
    return true;
  }

  start(setlist: Setlist, entry = 0): void {
    this.setlist.set(setlist);
    const e = setlist.entries[entry];
    if (e) void this.router.navigate(playRoute(e.piece), { queryParams: playParams(setlist.id, entry) });
  }

  /** Back from a viewer: to the setlist when playing one */
  backLink(): string[] {
    const list = this.setlist();
    return list ? ['/setlists', list.id] : ['/'];
  }
}
