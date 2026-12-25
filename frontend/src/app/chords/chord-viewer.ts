import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { forkJoin, from } from 'rxjs';
import { ChordSheetsService, MediaService, Piece, PieceMedia, PiecesService, Tuning } from '../api';
import { PlayAlong } from '../shared/play-along';
import { Band } from '../shared/band';
import { tuningInfo, TUNINGS } from './tunings';
import { actionForKey } from '../viewer/navigation';
import { ViewerSettings } from '../viewer/viewer-settings';
import { Accidentals, suggestCapo } from './chord';
import { DEFAULT_PIECE_VIEW, PieceView, PieceViewStore, Preferences, samePieceView } from '../shared/view-settings';
import { parseChordPro, Song } from './chordpro';
import { playback } from './playback';
import { ChordPanel, Instrument } from './chord-panel';
import { SongView } from './song-view';
import { AddToSetlist } from '../setlists/add-to-setlist';
import { SetlistBar } from '../setlists/setlist-bar';
import { SetlistPlay } from '../setlists/setlist-play';
import { beatsOf } from './strum';
import { Metronome } from '../shared/metronome';
import { MetronomeIndicator, MetronomePanel } from '../shared/metronome-panel';
import { AutoScroll, estimateDuration } from '../shared/auto-scroll';
import { AutoScrollBar } from '../shared/auto-scroll-bar';

const FONT_SIZES = [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.7, 1.9, 2.2];
const COLUMN_GAP = 48;

/** Shows a chord sheet with transposition, capo, font size and columns; the pedal scrolls by screen. */
@Component({
  selector: 'app-chord-viewer',
  imports: [
    RouterLink, MatButtonModule, MatButtonToggleModule, MatIconModule, MatMenuModule, MatProgressBarModule,
    MatSnackBarModule, MatTooltipModule, SongView, ChordPanel, SetlistBar, AddToSetlist,
    MetronomePanel, MetronomeIndicator, AutoScrollBar, PlayAlong,
  ],
  providers: [Metronome, AutoScroll],
  templateUrl: './chord-viewer.html',
  styleUrl: './chord-viewer.scss',
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
})
export class ChordViewer {
  private readonly piecesApi = inject(PiecesService);
  private readonly sheetsApi = inject(ChordSheetsService);
  private readonly mediaApi = inject(MediaService);
  readonly band = inject(Band);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly store = inject(PieceViewStore);
  readonly prefs = inject(Preferences);
  private readonly viewerSettings = inject(ViewerSettings);

  /** Route parameter */
  readonly id = input.required<string>();
  /** Query parameters while playing a setlist (see SetlistPlay) */
  readonly setlist = input<string>();
  readonly entry = input<string>();
  readonly at = input<string>();
  readonly play = inject(SetlistPlay);
  readonly metronome = inject(Metronome);
  readonly metronomeOpen = signal(false);
  /** recordings and videos to play along with (#31) */
  readonly media = signal<PieceMedia[]>([]);
  readonly playAlongOpen = signal(false);
  readonly autoScroll = inject(AutoScroll);

  readonly piece = signal<Piece | undefined>(undefined);
  readonly source = signal<Song | undefined>(undefined);
  /** tuning the diagrams are drawn for, stored with the song (#27) */
  readonly tuning = signal<Tuning>(Tuning.STANDARD);
  readonly tunings = TUNINGS;
  readonly tuningMenuLabel = computed(() => $localize`Stimmung: ${tuningInfo(this.tuning()).label}:tuning:`);
  /** this user's settings for the piece (server, #16) */
  readonly local = signal<PieceView>(DEFAULT_PIECE_VIEW);
  /** what the template shows: the piece's font size or the default, the rest from the defaults */
  readonly view = computed(() => {
    const p = this.prefs.value();
    return { fontSize: this.local().fontSize ?? p.chordFontSize, columns: p.chordColumns, diagrams: p.diagrams, largeDiagrams: p.largeDiagrams };
  });
  /** the font size differs from the default: offer to make it the default */
  readonly ownFontSize = computed(() => this.local().fontSize !== null && this.local().fontSize !== this.prefs.value().chordFontSize);
  private loaded?: { id: string; view: PieceView };
  readonly capos = Array.from({ length: 10 }, (_, i) => i);
  readonly toSetlist = $localize`Zurück zur Setlist`;
  readonly toPiece = $localize`Zurück zum Stück`;

  readonly playback = computed(() => {
    const song = this.source();
    if (!song) return undefined;
    const s = this.local();
    return playback(song, this.piece()?.key, s.transpose, s.capo, s.accidentals, s.simplify);
  });
  readonly suggestedCapo = computed(() => {
    const p = this.playback();
    return p ? suggestCapo(p.soundingChords, this.prefs.value().easyF) : null;
  });
  /** beats per bar and tempo for the strumming pattern */
  readonly beats = computed(() => beatsOf(this.piece()?.timeSignature ?? this.source()?.meta['time']));
  readonly tempo = computed(() => this.piece()?.tempo ?? (Number(this.source()?.meta['tempo']) || undefined));
  readonly songStrum = computed(() => this.source()?.meta['strum']);
  readonly strum = computed(() => this.local().strum ?? this.songStrum() ?? '');

  readonly changed = computed(() => {
    const s = this.local();
    return s.transpose !== 0 || s.capo !== null || s.accidentals !== 'auto';
  });

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private wakeLock?: WakeLockSentinel;

  constructor() {
    effect(() => this.load(this.id()));
    // band mode (#35): the leader shares piece and scroll position, phones scroll it; followers go along
    effect(() => {
      const p = this.piece();
      if (this.band.role() !== 'leader' || !p || p.id !== this.id() || !this.source()) return;
      untracked(() => this.publishPosition());
    });
    const turns = this.band.turns.subscribe((d) => this.scroll(d === 'next' ? 1 : -1));
    inject(DestroyRef).onDestroy(() => {
      turns.unsubscribe();
      clearTimeout(this.publishTimer);
    });
    effect(() => {
      const t = this.band.target();
      const p = this.piece();
      if (this.band.role() !== 'follower' || !t || !p || t.pieceId !== p.id || !this.source()) return;
      untracked(() => setTimeout(() => this.scrollToFraction(t.scroll ?? 0)));
    });
    effect(() => {
      const setlist = this.setlist();
      const entry = this.entry();
      untracked(() => void this.play.sync(setlist, entry));
    });
    // save what the user changes – not what was just loaded
    effect(() => {
      const view = this.local();
      const loaded = this.loaded;
      if (!loaded || samePieceView(view, loaded.view)) return;
      loaded.view = view;
      this.store.save(loaded.id, view);
    });
    void this.requestWakeLock();
    inject(DestroyRef).onDestroy(() => {
      if (this.loaded) this.store.flush(this.loaded.id);
      void this.wakeLock?.release().catch(() => undefined);
    });
  }

  private load(id: string): void {
    if (this.loaded) this.store.flush(this.loaded.id);
    this.loaded = undefined;
    forkJoin([this.piecesApi.getPiece({ pieceId: id }), this.sheetsApi.getChordSheet({ pieceId: id }), from(this.store.load(id))]).subscribe({
      next: ([piece, sheet, view]) => {
        this.loaded = { id, view };
        this.local.set(view);
        this.piece.set(piece);
        this.playAlongOpen.set(false);
        this.media.set([]);
        this.mediaApi.listMedia({ pieceId: id }).subscribe({ next: (m) => { if (this.piece()?.id === id) this.media.set(m); }, error: () => undefined });
        this.piecesApi.recordPlayed({ pieceId: id }).subscribe({ error: () => undefined }); // for "recently played"
        this.tuning.set(sheet.tuning ?? Tuning.STANDARD);
        const song = parseChordPro(sheet.source);
        this.source.set(song);
        this.autoScroll.stop();
        const lines = song.sections.flatMap((s) => s.lines).filter((l) => l.kind === 'lyrics' || l.kind === 'tab').length;
        const tempo = piece.tempo ?? (Number(song.meta['tempo']) || undefined);
        this.autoScroll.setDuration(view.scrollDuration ?? estimateDuration({ lines }, tempo, beatsOf(piece.timeSignature ?? song.meta['time'])));
        this.metronome.usePiece({
          tempo: piece.tempo ?? (Number(song.meta['tempo']) || undefined),
          timeSignature: piece.timeSignature ?? song.meta['time'],
        });
        // coming back from the next piece of a setlist: start at the end of this one
        if (untracked(this.at) === 'end') setTimeout(() => this.scrollToEnd());
      },
      error: (e: HttpErrorResponse) => {
        if (e.status === 404) {
          // a piece of type chord sheet without text yet: go and write it
          void this.router.navigate(['/pieces', id, 'chords', 'edit']);
        } else {
          this.snack.open($localize`Das Lied konnte nicht geladen werden`,
 'OK', { duration: 5000 });
        }
      },
    });
  }

  transpose(delta: number): void {
    this.local.update((s) => ({ ...s, transpose: ((s.transpose + delta + 17) % 12) - 5 }));
  }

  /** for beginners: triads only (#26) */
  toggleSimplify(): void {
    this.local.update((s) => ({ ...s, simplify: !s.simplify }));
  }

  setCapo(capo: number): void {
    this.local.update((s) => ({ ...s, capo }));
  }

  setAccidentals(accidentals: Accidentals): void {
    this.local.update((s) => ({ ...s, accidentals }));
  }

  /** Back to the original key and capo; the chosen strumming pattern stays */
  reset(): void {
    this.local.update((s) => ({ ...s, transpose: 0, capo: null, accidentals: 'auto' }));
  }

  setTuning(tuning: Tuning): void {
    const id = this.loaded?.id;
    const before = this.tuning();
    this.tuning.set(tuning);
    if (!id) return;
    this.sheetsApi.setChordSheetTuning({ pieceId: id, setChordSheetTuningRequest: { tuning } }).subscribe({
      error: () => {
        this.tuning.set(before);
        this.snack.open($localize`Stimmung konnte nicht gespeichert werden`, 'OK', { duration: 5000 });
      },
    });
  }

  async openTuner(): Promise<void> {
    const { TunerDialog } = await import('../shared/tuner');
    this.dialog.open(TunerDialog, { data: { tuning: this.tuning() }, autoFocus: false });
  }

  toggleLeftHanded(): void {
    this.prefs.update({ leftHanded: !this.prefs.value().leftHanded });
  }

  toggleEasyF(): void {
    this.prefs.update({ easyF: !this.prefs.value().easyF });
  }

  setDiagrams(diagrams: 'off' | Instrument): void {
    this.prefs.update({ diagrams });
  }

  toggleLargeDiagrams(): void {
    this.prefs.update({ largeDiagrams: !this.prefs.value().largeDiagrams });
  }

  setStrum(strum: string | null): void {
    this.local.update((s) => ({ ...s, strum }));
  }

  /** Font size of this song; "Als Standard" makes it the size for all songs */
  fontSize(delta: number): void {
    const current = this.view().fontSize;
    const i = FONT_SIZES.findIndex((f) => f >= current - 0.001);
    const next = FONT_SIZES[Math.max(0, Math.min(FONT_SIZES.length - 1, (i < 0 ? 4 : i) + delta))];
    this.local.update((s) => ({ ...s, fontSize: next }));
  }

  fontSizeAsDefault(): void {
    this.prefs.update({ chordFontSize: this.view().fontSize });
    this.local.update((s) => ({ ...s, fontSize: null }));
  }

  setColumns(columns: 1 | 2): void {
    if (columns === 2) this.autoScroll.stop();
    this.prefs.update({ chordColumns: columns });
  }

  /** Auto-scroll runs down one column: two columns switch to one. */
  startAutoScroll(): void {
    if (this.view().columns === 2) this.setColumns(1);
    setTimeout(() => {
      const el = this.scroller()?.nativeElement;
      if (el) this.autoScroll.start(el);
    });
  }

  /** A tap on the song pauses or resumes auto-scroll. */
  onSongTap(event: Event): void {
    if (this.autoScroll.state() === 'off') return;
    if (event.target instanceof Element && event.target.closest('button, a')) return;
    this.autoScroll.toggle();
  }

  saveScrollDuration(seconds: number): void {
    this.local.update((s) => ({ ...s, scrollDuration: seconds }));
  }

  /** One screen forward or back: down in one column, to the next two columns in two. */
  scroll(direction: 1 | -1): void {
    const el = this.scroller()?.nativeElement;
    if (!el) return;
    // at the end (or start) of the song the pedal continues in the setlist
    if (this.atEdge(el, direction) && this.play.go(direction)) return;
    if (this.view().columns === 2) {
      el.scrollBy({ left: direction * (el.clientWidth + COLUMN_GAP), behavior: 'smooth' });
    } else {
      el.scrollBy({ top: direction * el.clientHeight * 0.85, behavior: 'smooth' });
    }
  }

  private atEdge(el: HTMLElement, direction: 1 | -1): boolean {
    if (this.view().columns === 2) {
      return direction > 0 ? el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 : el.scrollLeft <= 2;
    }
    return direction > 0 ? el.scrollTop + el.clientHeight >= el.scrollHeight - 2 : el.scrollTop <= 2;
  }

  private publishTimer?: ReturnType<typeof setTimeout>;

  /** Scrolled by hand, auto-scroll or pedal: followers see it shortly after. */
  onScrolled(): void {
    if (this.band.role() !== 'leader') return;
    clearTimeout(this.publishTimer);
    this.publishTimer = setTimeout(() => this.publishPosition(), 120);
  }

  private publishPosition(): void {
    const p = this.piece();
    if (!p) return;
    this.band.publish({ pieceId: p.id, title: p.title, kind: 'CHORD_SHEET', page: 0, scroll: this.scrollFraction() });
  }

  private scrollFraction(): number {
    const el = this.scroller()?.nativeElement;
    if (!el) return 0;
    const two = this.view().columns === 2;
    const range = two ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
    return range > 0 ? Math.round(((two ? el.scrollLeft : el.scrollTop) / range) * 1000) / 1000 : 0;
  }

  private scrollToFraction(f: number): void {
    const el = this.scroller()?.nativeElement;
    if (!el) return;
    if (this.view().columns === 2) el.scrollTo({ left: f * (el.scrollWidth - el.clientWidth), behavior: 'smooth' });
    else el.scrollTo({ top: f * (el.scrollHeight - el.clientHeight), behavior: 'smooth' });
  }

  private scrollToEnd(): void {
    const el = this.scroller()?.nativeElement;
    el?.scrollTo({ top: el.scrollHeight, left: el.scrollWidth });
  }

  onKey(event: KeyboardEvent): void {
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, [contenteditable], .mat-mdc-menu-panel')) return;
    const action = actionForKey(event.key, this.viewerSettings.keys());
    if (!action) return;
    event.preventDefault();
    if (event.repeat) return;
    // while scrolling by itself, "next" pauses and resumes
    if (this.autoScroll.state() !== 'off' && action === 'next') {
      this.autoScroll.toggle();
      return;
    }
    this.scroll(action === 'next' ? 1 : -1);
  }

  signed(n: number): string {
    return n > 0 ? `+${n}` : String(n);
  }

  onVisibilityChange(): void {
    if (document.visibilityState === 'visible') void this.requestWakeLock();
  }

  private async requestWakeLock(): Promise<void> {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      // not supported or denied – the song is still shown
    }
  }
}
