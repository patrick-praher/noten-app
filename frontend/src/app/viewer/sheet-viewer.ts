import {
  Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSliderModule } from '@angular/material/slider';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { firstValueFrom } from 'rxjs';
import { MediaService, Piece, PieceMedia, PiecesService } from '../api';
import { PlayAlong } from '../shared/play-along';
import { Band } from '../shared/band';
import { fileUrl } from '../shared/urls';
import {
  Action, actionForKey, alignToView, bindKey, DEFAULT_KEYS, DisplayMode, halfPageApplies, keyLabel, Layout,
  neighbourViews, resolveLayout, swipeAction, tapZone, turn, turnHalf, visiblePages,
} from './navigation';
import { MatDialog } from '@angular/material/dialog';
import { Bookmark, LinkPoint } from '../api';
import { NameDialog, NameDialogData } from '../shared/name-dialog';
import { leave, pedalJump, toPage, toShown } from './marks';
import { MarksPanel } from './marks-panel';
import { clampCrop, commonMargins, halfView, isCropped, marginsOf, MAX_CROP, NO_CROP } from './page-display';
import { PageSource } from './page-source';
import { RenderCache } from './render-cache';
import { addTurn, normalize, rotationList, rotationMap, Rotations, turnAnnotation, turnLink } from './rotation';
import { ViewerSettings } from './viewer-settings';
import { Crop, DEFAULT_PIECE_VIEW, PieceView, PieceViewStore, Preferences, samePieceView } from '../shared/view-settings';
import { AddToSetlist } from '../setlists/add-to-setlist';
import { SetlistBar } from '../setlists/setlist-bar';
import { SetlistPlay } from '../setlists/setlist-play';
import { Metronome } from '../shared/metronome';
import { MetronomeIndicator, MetronomePanel } from '../shared/metronome-panel';
import { AutoScroll, estimateDuration } from '../shared/auto-scroll';
import { AutoScrollBar } from '../shared/auto-scroll-bar';

const PAGE_GAP = 4;
const MENU_HIDE_MS = 3000;

/**
 * Full-screen sheet music reader for tablets: tap zones, swipe and Bluetooth pedal page turns,
 * one or two pages depending on orientation, pre-rendered neighbour pages, screen wake lock.
 */
import { AnnotationStore } from './annotation-store';
import { PageBox } from './annotations';
import { InkLayer } from './ink-layer';
import { InkToolbar } from './ink-toolbar';

@Component({
  selector: 'app-sheet-viewer',
  imports: [
    RouterLink, MatButtonModule, MatButtonToggleModule, MatIconModule, MatProgressSpinnerModule,
    MatSliderModule, MatSlideToggleModule, SetlistBar, AddToSetlist, MetronomePanel, MetronomeIndicator,
    AutoScrollBar, MarksPanel, InkLayer, InkToolbar, PlayAlong,
  ],
  providers: [Metronome, AutoScroll, AnnotationStore],
  templateUrl: './sheet-viewer.html',
  styleUrl: './sheet-viewer.scss',
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:visibilitychange)': 'onVisibilityChange()',
    '(document:fullscreenchange)': 'onFullscreenChange()',
  },
})
export class SheetViewer {
  readonly removeKeyLabel = (key: string) => $localize`Taste ${keyLabel(key)}:key: entfernen`;
  private readonly api = inject(PiecesService);
  private readonly mediaApi = inject(MediaService);
  readonly band = inject(Band);
  private readonly router = inject(Router);
  readonly settings = inject(ViewerSettings);
  readonly prefs = inject(Preferences);
  private readonly store = inject(PieceViewStore);
  /** this user's settings for the open piece (server, #16) */
  readonly pieceView = signal<PieceView>(DEFAULT_PIECE_VIEW);
  private pieceViewId?: string;
  /** display mode of this piece, else the default */
  readonly mode = computed(() => this.pieceView().displayMode ?? this.prefs.value().displayMode);
  readonly ownMode = computed(() => this.pieceView().displayMode !== null && this.pieceView().displayMode !== this.prefs.value().displayMode);

  /** Route parameter */
  readonly id = input.required<string>();
  /** Query parameters while playing a setlist (see SetlistPlay) */
  readonly setlist = input<string>();
  readonly entry = input<string>();
  readonly at = input<string>();
  readonly play = inject(SetlistPlay);

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly pagesEl = viewChild.required<ElementRef<HTMLElement>>('pages');

  readonly piece = signal<Piece | undefined>(undefined);
  readonly pageCount = signal(0);
  readonly first = signal(0);
  /** half-page view: the top of the next page over the bottom of this one (#20) */
  readonly half = signal(false);
  readonly halfPage = computed(() => this.pieceView().halfPage && halfPageApplies(this.layout()));
  readonly onePageView = computed(() => halfPageApplies(this.layout()));
  readonly crop = computed(() => this.pieceView().crop ?? NO_CROP);
  readonly detecting = signal(false);
  /** turned pages (#75) */
  readonly rotations = computed(() => rotationMap(this.pieceView().rotations));
  /** night mode, brightness and contrast of the pages as one CSS filter */
  readonly pageFilter = computed(() => {
    const { brightness, contrast } = this.pieceView();
    const parts = [
      this.prefs.value().nightMode ? 'invert(1) hue-rotate(180deg)' : '',
      brightness !== 1 ? `brightness(${brightness})` : '',
      contrast !== 1 ? `contrast(${contrast})` : '',
    ].filter(Boolean);
    return parts.length ? parts.join(' ') : 'none';
  });
  readonly maxCrop = MAX_CROP * 100;
  readonly cropSides: { side: keyof Crop; label: string }[] = [
    { side: 'top', label: $localize`Oben` }, { side: 'bottom', label: $localize`Unten` },
    { side: 'left', label: $localize`Links` }, { side: 'right', label: $localize`Rechts` },
  ];
  readonly layout = signal<Layout>({ pagesPerView: 1, fitWidth: false });
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly menuVisible = signal(true);
  readonly settingsOpen = signal(false);
  readonly metronomeOpen = signal(false);
  /** recordings and videos to play along with (#31) */
  readonly media = signal<PieceMedia[]>([]);
  readonly playAlongOpen = signal(false);
  private readonly dialog = inject(MatDialog);
  // ---- bookmarks and jump marks (#21)
  readonly marksOpen = signal(false);
  /** drawing on the pages (#19) */
  readonly ink = inject(AnnotationStore);
  readonly drawing = signal(false);
  readonly inkBoxes = signal<PageBox[]>([]);
  /** placing a jump mark: first its spot, then its target */
  readonly placing = signal<'source' | 'target' | null>(null);
  private draft?: { page: number; x: number; y: number };
  /** jump marks on the shown pages, in pixels of the page area */
  readonly markBoxes = signal<{ index: number; left: number; top: number; label: string }[]>([]);
  /** where a jump came from, for "zurück" */
  readonly jumpBack = signal<{ first: number; half: boolean; passes: Map<number, number>; page: number } | null>(null);
  /** how often each page was left forward (for the pedal and D.S. al Coda) */
  private passes = new Map<number, number>();
  readonly jumpLabel = $localize`Sprung`;
  readonly backLabel = computed(() => $localize`Zurück zu Seite ${(this.jumpBack()?.page ?? 0) + 1}:page:`);
  readonly metronome = inject(Metronome);
  readonly autoScroll = inject(AutoScroll);
  /** auto-scroll is turning to the next page */
  private autoTurning = false;
  readonly learning = signal<Action | null>(null);
  readonly edgeHint = signal<string | null>(null);
  readonly isFullscreen = signal(!!document.fullscreenElement);

  readonly visible = computed(() => visiblePages(this.first(), this.pageCount(), this.layout()));
  readonly pageLabel = computed(() => {
    const v = this.visible();
    if (!v.length) return '';
    const range = v.length > 1 ? `${v[0] + 1}–${v[v.length - 1] + 1}` : this.half() ? `${v[0] + 1}–${v[0] + 2}` : `${v[0] + 1}`;
    return `${range} / ${this.pageCount()}`;
  });
  readonly keyLabel = keyLabel;
  readonly toSetlist = $localize`Zurück zur Setlist`;
  readonly toLibrary = $localize`Zur Bibliothek`;

  readonly actions: Action[] = ['next', 'prev'];
  /** last view of the piece: the next pedal press continues in the setlist */
  readonly atLastView = computed(() => this.pageCount() > 0 && (this.halfPage()
    ? turnHalf({ first: this.first(), half: this.half() }, this.pageCount(), 'next') === null
    : turn(this.first(), this.pageCount(), this.layout(), 'next') === null));
  readonly modes: { value: DisplayMode; icon: string; label: string }[] = [
    { value: 'auto', icon: 'screen_rotation', label: $localize`Automatisch (hoch: 1 Seite, quer: 2 Seiten)` },
    { value: 'single', icon: 'description', label: $localize`Eine Seite` },
    { value: 'double', icon: 'menu_book', label: $localize`Zwei Seiten` },
    { value: 'width', icon: 'fit_page_width', label: $localize`Seitenbreite (scrollen)` },
  ];

  private source?: PageSource;
  private cache?: RenderCache;
  private showToken = 0;
  private menuTimer?: ReturnType<typeof setTimeout>;
  private hintTimer?: ReturnType<typeof setTimeout>;
  private resizeTimer?: ReturnType<typeof setTimeout>;
  private wakeLock?: WakeLockSentinel;
  private enteredFullscreen = false;
  private pointer?: { x: number; y: number; id: number };

  constructor() {
    // the click that opened the viewer still counts as user activation → fullscreen is allowed
    if (this.prefs.value().autoFullscreen) this.enterFullscreen();
    void this.requestWakeLock();
    this.scheduleMenuHide();

    effect(() => {
      const setlist = this.setlist();
      const entry = this.entry();
      untracked(() => void this.play.sync(setlist, entry));
    });
    effect(() => {
      const id = this.id();
      untracked(() => void this.open(id));
    });
    // display mode changed in the toolbar
    effect(() => {
      this.mode();
      untracked(() => this.applyLayout());
    });

    const observer = new ResizeObserver(() => {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => this.applyLayout(), 120);
    });
    effect(() => observer.observe(this.stage().nativeElement));

    // band mode (#35): the leader's page goes to the followers and phones turn it; followers go along
    effect(() => {
      const p = this.piece();
      const page = this.visible()[0];
      if (this.band.role() !== 'leader' || !p || this.loading() || page === undefined || p.id !== this.id()) return;
      untracked(() => this.band.publish({ pieceId: p.id, title: p.title, kind: 'SHEET', page }));
    });
    const turns = this.band.turns.subscribe((d) => this.turnPage(d));
    effect(() => {
      const t = this.band.target();
      const p = this.piece();
      const count = this.pageCount();
      if (this.band.role() !== 'follower' || !t || !p || t.pieceId !== p.id || this.loading() || !count) return;
      untracked(() => {
        if (!this.visible().includes(t.page)) this.goTo(Math.min(t.page, count - 1));
      });
    });

    inject(DestroyRef).onDestroy(() => {
      turns.unsubscribe();
      if (this.pieceViewId) this.store.flush(this.pieceViewId);
      observer.disconnect();
      clearTimeout(this.menuTimer);
      clearTimeout(this.hintTimer);
      clearTimeout(this.resizeTimer);
      this.source?.destroy();
      void this.wakeLock?.release().catch(() => undefined);
      if (this.enteredFullscreen && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    });
  }

  // ---- loading & rendering ------------------------------------------------------

  private async open(id: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      if (this.pieceViewId) this.store.flush(this.pieceViewId);
      this.pieceViewId = undefined;
      this.drawing.set(false);
      const [piece, view] = await Promise.all([
        firstValueFrom(this.api.getPiece({ pieceId: id })), this.store.load(id), this.ink.load(id),
      ]);
      this.pieceView.set(view);
      this.pieceViewId = id;
      this.piece.set(piece);
      this.playAlongOpen.set(false);
      this.media.set([]);
      firstValueFrom(this.mediaApi.listMedia({ pieceId: id })).then((m) => { if (this.piece()?.id === id) this.media.set(m); }, () => undefined);
      this.api.recordPlayed({ pieceId: id }).subscribe({ error: () => undefined }); // for "recently played"
      this.metronome.usePiece(piece);
      this.autoScroll.stop();
      if (!piece.files.length) {
        this.error.set($localize`Dieses Stück hat keine Notendatei.`);
        return;
      }
      if (piece.files[0].mimeType.includes('musicxml')) {
        // MusicXML is engraved by the score viewer (#33); setlist parameters go along
        void this.router.navigate(['/pieces', id, 'score'], { replaceUrl: true, queryParamsHandling: 'preserve' });
        return;
      }
      this.source?.destroy();
      this.source = await PageSource.load(piece.files, (f) => fileUrl(piece.id, f.id));
      this.cache = new RenderCache(this.source);
      this.pageCount.set(this.source.count);
      this.autoScroll.setDuration(view.scrollDuration ?? estimateDuration({ pages: this.source.count }));
      // in a setlist a piece starts at the top, or at its end when coming back from the next one
      this.half.set(false);
      this.passes = new Map();
      this.jumpBack.set(null);
      this.placing.set(null);
      this.first.set(this.at() === 'end' ? this.source.count - 1 : this.setlist() ? 0 : Math.min(view.lastPage, this.source.count - 1));
      this.applyLayout();
    } catch (e) {
      console.error(e);
      this.error.set($localize`Die Noten konnten nicht geladen werden.`);
    } finally {
      this.loading.set(false);
    }
  }

  /** Recomputes layout and render size after load, resize/rotation or a mode change. */
  private applyLayout(): void {
    if (!this.cache) return;
    const el = this.stage().nativeElement;
    const width = el.clientWidth;
    const height = el.clientHeight;
    if (!width || !height) return;
    const layout = resolveLayout(this.mode(), width, height);
    this.layout.set(layout);
    if (!this.halfPage()) this.half.set(false);
    this.first.set(alignToView(this.first(), this.pageCount(), layout));
    const n = layout.pagesPerView;
    this.cache.setBox({
      width: (width - PAGE_GAP * (n - 1)) / n,
      height,
      fitWidth: layout.fitWidth,
      dpr: window.devicePixelRatio || 1,
      crop: this.pieceView().crop,
      rotations: this.rotations(),
    });
    void this.show('keep');
  }

  private async show(scroll: 'top' | 'bottom' | 'keep' = 'top'): Promise<void> {
    const cache = this.cache;
    if (!cache) return;
    const token = ++this.showToken;
    const pages = this.visible();
    const half = this.half() && pages[0] + 1 < this.pageCount();
    let canvases: HTMLCanvasElement[];
    try {
      canvases = await Promise.all((half ? [pages[0], pages[0] + 1] : pages).map((i) => cache.get(i)));
      if (half) canvases = [halfView(canvases[0], canvases[1])];
    } catch (e) {
      if (token === this.showToken && !isStale(e)) {
        console.error(e);
        this.error.set($localize`Seite konnte nicht dargestellt werden.`);
      }
      return;
    }
    if (token !== this.showToken) return; // a newer turn won the race
    this.pagesEl().nativeElement.replaceChildren(...canvases);
    const stage = this.stage().nativeElement;
    if (scroll === 'top') stage.scrollTop = 0;
    if (scroll === 'bottom') stage.scrollTop = stage.scrollHeight;
    this.placeMarks(half ? [] : canvases, pages);
    this.updatePieceView({ lastPage: pages[0] });
    cache.prefetch(neighbourViews(this.first(), this.pageCount(), this.layout()).flat());
  }

  // ---- page turning ----------------------------------------------------------

  turnPage(action: Action): void {
    if (!this.cache) return;
    this.jumpBack.set(null);
    const layout = this.layout();
    const stage = this.stage().nativeElement;
    if (layout.fitWidth) {
      // in fit-width mode a pedal press first scrolls through the page
      const step = stage.clientHeight * 0.85;
      if (action === 'next' && stage.scrollTop + stage.clientHeight < stage.scrollHeight - 2) {
        stage.scrollBy({ top: step, behavior: 'smooth' });
        return;
      }
      if (action === 'prev' && stage.scrollTop > 2) {
        stage.scrollBy({ top: -step, behavior: 'smooth' });
        return;
      }
    }
    // leaving the view forward: a jump mark whose pass has come takes the pedal along (#21)
    if (action === 'next' && !this.placing() && (!this.halfPage() || this.half())) {
      const jump = pedalJump(this.pieceView().links, this.visible(), this.passes);
      if (jump >= 0) {
        void this.follow(jump);
        return;
      }
      leave(this.passes, this.visible());
    }
    if (this.halfPage()) {
      const pos = turnHalf({ first: this.first(), half: this.half() }, this.pageCount(), action);
      if (pos === null) {
        this.atEdge(action);
        return;
      }
      this.first.set(pos.first);
      this.half.set(pos.half);
      void this.show();
      return;
    }
    const target = turn(this.first(), this.pageCount(), layout, action);
    if (target === null) {
      this.atEdge(action);
      return;
    }
    this.first.set(target);
    void this.show(action === 'prev' && layout.fitWidth ? 'bottom' : 'top');
  }

  /** End or start of the piece: in a setlist the next piece follows. */
  private atEdge(action: Action): void {
    if (!this.play.go(action === 'next' ? 1 : -1)) this.hint(action === 'next' ? $localize`Ende` : $localize`Anfang`);
  }

  goTo(page: number): void {
    this.half.set(false);
    this.first.set(alignToView(page, this.pageCount(), this.layout()));
    void this.show();
  }

  onKey(event: KeyboardEvent): void {
    const learning = this.learning();
    if (learning) {
      event.preventDefault();
      if (event.key !== 'Escape') this.settings.keys.update((k) => bindKey(k, learning, event.key));
      this.learning.set(null);
      return;
    }
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, [contenteditable]')) return;
    if (this.drawing()) {
      const undo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z';
      if (undo) {
        event.preventDefault();
        if (event.shiftKey) this.ink.redo();
        else this.ink.undo();
        return;
      }
      if (event.key === 'Escape' && !document.querySelector('.cdk-overlay-pane')) {
        this.stopDrawing();
        return;
      }
    }
    const action = actionForKey(event.key, this.settings.keys());
    if (!action) return;
    event.preventDefault();
    if (event.repeat) return; // a held pedal must not race through the piece
    // while scrolling by itself, "next" pauses and resumes
    if (this.autoScroll.state() !== 'off' && action === 'next') {
      this.toggleAutoScrollPause();
      return;
    }
    this.turnPage(action);
  }

  onPointerDown(event: PointerEvent): void {
    if (!event.isPrimary) return;
    this.pointer = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }

  onPointerUp(event: PointerEvent): void {
    const start = this.pointer;
    this.pointer = undefined;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const swipe = swipeAction(dx, dy);
    if (swipe && !this.layout().fitWidth) {
      this.turnPage(swipe);
      return;
    }
    if (Math.hypot(dx, dy) > 12) return; // a scroll or an aborted swipe
    if (this.placing()) {
      void this.placeAt(event.clientX, event.clientY);
      return;
    }
    if (this.autoScroll.state() !== 'off') {
      this.toggleAutoScrollPause();
      return;
    }
    const rect = this.stage().nativeElement.getBoundingClientRect();
    const zone = tapZone(event.clientX - rect.left, rect.width);
    if (zone === 'menu') this.toggleMenu();
    else this.turnPage(zone);
  }

  // ---- chrome ------------------------------------------------------------------

  toggleMenu(): void {
    this.menuVisible.update((v) => !v);
    if (this.menuVisible()) this.scheduleMenuHide();
  }

  keepMenu(): void {
    clearTimeout(this.menuTimer);
  }

  scheduleMenuHide(): void {
    clearTimeout(this.menuTimer);
    this.menuTimer = setTimeout(() => {
      if (!this.settingsOpen() && !this.metronomeOpen() && !this.marksOpen() && !this.playAlongOpen()) this.menuVisible.set(false);
    }, MENU_HIDE_MS);
  }

  /** Auto-scroll needs the page width mode: it switches to it for this piece. */
  startAutoScroll(): void {
    if (this.mode() !== 'width') this.setMode('width');
    this.menuVisible.set(false);
    this.settingsOpen.set(false);
    // after the new layout has been drawn
    setTimeout(() => {
      this.autoScroll.start(this.stage().nativeElement, {
        share: 1 / Math.max(1, this.pageCount()),
        onEnd: () => this.autoScrollEnd(),
      });
    }, this.layout().fitWidth ? 0 : 400);
  }

  private autoScrollEnd(): boolean {
    if (this.autoTurning) return true;
    const target = turn(this.first(), this.pageCount(), this.layout(), 'next');
    if (target === null) {
      this.hint($localize`Ende`);
      return false;
    }
    this.autoTurning = true;
    this.first.set(target);
    void this.show('top').finally(() => {
      this.autoTurning = false;
      this.autoScroll.restart();
    });
    return true;
  }

  toggleAutoScrollPause(): void {
    this.autoScroll.toggle();
    // paused: the bar is there to change something
    this.menuVisible.set(this.autoScroll.state() === 'paused');
    clearTimeout(this.menuTimer);
  }

  saveScrollDuration(seconds: number): void {
    this.updatePieceView({ scrollDuration: seconds });
  }

  togglePlayAlong(): void {
    this.playAlongOpen.update((v) => !v);
    if (this.playAlongOpen()) {
      this.settingsOpen.set(false);
      this.marksOpen.set(false);
      this.metronomeOpen.set(false);
    } else this.scheduleMenuHide();
  }

  toggleMetronome(): void {
    this.metronomeOpen.update((v) => !v);
    if (this.metronomeOpen()) {
      this.settingsOpen.set(false);
      this.marksOpen.set(false);
      this.playAlongOpen.set(false);
    }
    else this.scheduleMenuHide();
  }

  toggleSettings(): void {
    this.settingsOpen.update((v) => !v);
    if (this.settingsOpen()) {
      this.metronomeOpen.set(false);
      this.marksOpen.set(false);
      this.playAlongOpen.set(false);
    }
    this.learning.set(null);
    if (!this.settingsOpen()) this.scheduleMenuHide();
  }

  /** Display mode of this piece; "Für alle Stücke" makes it the default */
  setMode(mode: DisplayMode): void {
    if (mode !== 'width') this.autoScroll.stop();
    this.updatePieceView({ displayMode: mode });
    this.scheduleMenuHide();
  }

  modeLabel(): string {
    return this.modes.find((m) => m.value === this.mode())?.label ?? '';
  }

  modeAsDefault(): void {
    this.prefs.update({ displayMode: this.mode() });
    this.updatePieceView({ displayMode: null });
  }

  setAutoFullscreen(on: boolean): void {
    this.prefs.update({ autoFullscreen: on });
  }

  // ---- bookmarks and jump marks (#21) ---------------------------------------------

  /** Drawing mode: the tools show at the bottom; pedal and keys still turn pages. */
  startDrawing(): void {
    if (this.half()) {
      this.half.set(false);
      void this.show('keep');
    }
    this.autoScroll.stop();
    this.drawing.set(true);
    this.menuVisible.set(false);
    this.settingsOpen.set(false);
    this.marksOpen.set(false);
    this.metronomeOpen.set(false);
  }

  stopDrawing(): void {
    this.drawing.set(false);
    this.ink.flush();
  }

  toggleMarks(): void {
    this.marksOpen.update((v) => !v);
    if (this.marksOpen()) {
      this.settingsOpen.set(false);
      this.metronomeOpen.set(false);
      this.playAlongOpen.set(false);
    } else {
      this.scheduleMenuHide();
    }
  }

  goToMark(page: number): void {
    this.marksOpen.set(false);
    this.goTo(page);
    this.scheduleMenuHide();
  }

  async addBookmark(): Promise<void> {
    const page = this.visible()[0] ?? 0;
    const name = await this.askName({ title: $localize`Lesezeichen`, action: $localize`Speichern`, name: $localize`Seite ${page + 1}:page:` });
    if (!name) return;
    this.updatePieceView({ bookmarks: [...this.pieceView().bookmarks, { name, page }] });
  }

  removeBookmark(b: Bookmark): void {
    this.updatePieceView({ bookmarks: this.pieceView().bookmarks.filter((x) => x !== b) });
  }

  removeLink(index: number): void {
    this.updatePieceView({ links: this.pieceView().links.filter((_, i) => i !== index) });
    void this.show('keep');
  }

  setLinkPass(index: number, pass: number): void {
    this.updatePieceView({ links: this.pieceView().links.map((l, i) => (i === index ? { ...l, pass: pass === 1 ? undefined : pass } : l)) });
  }

  /** Placing a jump mark: tap its spot, turn to the target, tap the target. */
  startLink(): void {
    this.marksOpen.set(false);
    this.menuVisible.set(false);
    this.draft = undefined;
    this.placing.set('source');
    if (this.half()) {
      this.half.set(false);
      void this.show('keep');
    }
  }

  cancelLink(): void {
    this.placing.set(null);
    this.draft = undefined;
  }

  private async placeAt(clientX: number, clientY: number): Promise<void> {
    const canvases = Array.from(this.pagesEl().nativeElement.querySelectorAll('canvas'));
    const k = canvases.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    });
    if (k < 0) return;
    const rect = canvases[k].getBoundingClientRect();
    const page = this.visible()[k];
    const point = toPage({ x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height }, this.pieceView().crop);
    if (this.placing() === 'source') {
      this.draft = { page, ...point };
      this.placing.set('target');
      return;
    }
    const source = this.draft;
    if (!source) return;
    this.placing.set(null);
    const label = await this.askName({
      title: $localize`Sprungmarke benennen`, action: $localize`Speichern`,
      name: page < source.page ? 'D.S.' : 'Coda', placeholder: $localize`z. B. D.S., D.C., Coda, Wiederholung`,
    });
    if (!label) return;
    const link: LinkPoint = { page: source.page, x: source.x, y: source.y, targetPage: page, targetY: point.y, label };
    this.updatePieceView({ links: [...this.pieceView().links, link] });
    this.goTo(source.page); // back to where the mark is
  }

  /** Goes to the target of a jump mark; "zurück" returns. */
  async follow(index: number): Promise<void> {
    const link = this.pieceView().links[index];
    if (!link || link.targetPage >= this.pageCount() || this.placing()) return;
    const passes = new Map(this.passes);
    leave(this.passes, this.visible());
    this.jumpBack.set({ first: this.first(), half: this.half(), passes, page: this.visible()[0] });
    this.half.set(false);
    this.first.set(alignToView(link.targetPage, this.pageCount(), this.layout()));
    await this.show('top');
    if (this.layout().fitWidth) {
      const canvas = this.pagesEl().nativeElement.querySelector('canvas');
      const y = toShown({ x: 0.5, y: link.targetY }, this.pieceView().crop)?.y ?? 0;
      if (canvas) this.stage().nativeElement.scrollTop = canvas.offsetTop + y * canvas.offsetHeight - 24;
    }
  }

  back(): void {
    const b = this.jumpBack();
    if (!b) return;
    this.jumpBack.set(null);
    this.passes = b.passes;
    this.first.set(b.first);
    this.half.set(b.half);
    void this.show('top');
  }

  private placeMarks(canvases: HTMLCanvasElement[], pages: number[]): void {
    const { links, crop } = this.pieceView();
    this.inkBoxes.set(canvases.map((c, k) => ({ page: pages[k], left: c.offsetLeft, top: c.offsetTop, width: c.offsetWidth, height: c.offsetHeight })));
    const boxes: { index: number; left: number; top: number; label: string }[] = [];
    canvases.forEach((c, k) => {
      links.forEach((l, index) => {
        if (l.page !== pages[k]) return;
        const s = toShown(l, crop);
        if (s) boxes.push({ index, left: c.offsetLeft + s.x * c.offsetWidth, top: c.offsetTop + s.y * c.offsetHeight, label: l.label || this.jumpLabel });
      });
    });
    this.markBoxes.set(boxes);
  }

  private askName(data: NameDialogData): Promise<string | undefined> {
    return firstValueFrom(this.dialog.open<NameDialog, NameDialogData, string>(NameDialog, { data }).afterClosed());
  }

  // ---- display adjustments (#20) ------------------------------------------------

  setNightMode(on: boolean): void {
    this.prefs.update({ nightMode: on });
  }

  setHalfPage(on: boolean): void {
    this.updatePieceView({ halfPage: on });
    if (!on && this.half()) {
      this.half.set(false);
      void this.show('keep');
    }
  }

  setCropSide(side: keyof Crop, percent: number): void {
    this.setCrop({ ...this.crop(), [side]: clampCrop(percent / 100) });
  }

  setCrop(crop: Crop | null): void {
    this.updatePieceView({ crop: isCropped(crop) ? crop : null });
    this.applyLayout();
  }

  cropPercent(side: keyof Crop): number {
    return Math.round(this.crop()[side] * 100);
  }

  /** Finds the white margins on up to six pages spread over the piece; the smallest win. */
  async detectMargins(): Promise<void> {
    const source = this.source;
    if (!source || this.detecting()) return;
    this.detecting.set(true);
    try {
      const n = source.count;
      const sample = [...new Set(Array.from({ length: Math.min(6, n) }, (_, i) => Math.round((i * (n - 1)) / Math.max(1, Math.min(6, n) - 1))))];
      const margins: Crop[] = [];
      for (const i of sample) {
        const canvas = await source.render(i, { width: 360, height: 510, fitWidth: false, dpr: 1, rotations: this.rotations() });
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) continue;
        margins.push(marginsOf(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height));
      }
      const crop = commonMargins(margins);
      this.setCrop(crop);
      if (!isCropped(crop)) this.hint($localize`Keine weißen Ränder gefunden`);
    } catch (e) {
      console.error(e);
      this.hint($localize`Ränder konnten nicht erkannt werden`);
    } finally {
      this.detecting.set(false);
    }
  }

  /** Turns the pages in view (or all pages) clockwise by delta degrees, with their drawings and marks. */
  async turnPages(delta: number, all = false): Promise<void> {
    const source = this.source;
    if (!source) return;
    const pages = all ? Array.from({ length: source.count }, (_, i) => i) : this.visible();
    const before = this.rotations();
    const after = addTurn(before, pages, delta);
    await this.applyTurn(source, before, after, pages);
  }

  async resetRotation(): Promise<void> {
    const source = this.source;
    if (!source) return;
    const before = this.rotations();
    await this.applyTurn(source, before, new Map(), [...before.keys()]);
  }

  private async applyTurn(source: PageSource, before: Rotations, after: Rotations, pages: number[]): Promise<void> {
    const step = (p: number) => normalize((after.get(p) ?? 0) - (before.get(p) ?? 0));
    const changed = pages.filter((p) => step(p) !== 0);
    if (!changed.length) return;
    // drawings are in units of the page as shown, so they need its shape before this turn
    const aspects = new Map<number, number>();
    for (const p of changed) {
      if (!this.ink.pages()[p]?.length) continue;
      const stored = await source.aspect(p);
      aspects.set(p, (before.get(p) ?? 0) % 180 ? 1 / stored : stored);
    }
    this.ink.transform(changed, (p, a) => turnAnnotation(a, step(p), aspects.get(p) ?? 1));
    const links = this.pieceView().links.map((l) => (step(l.page) || step(l.targetPage) ? turnLink(l, step(l.page), step(l.targetPage)) : l));
    this.updatePieceView({ rotations: rotationList(after), links });
    this.applyLayout();
  }

  setBrightness(value: number): void {
    this.updatePieceView({ brightness: Math.round(value * 100) / 100 });
  }

  setContrast(value: number): void {
    this.updatePieceView({ contrast: Math.round(value * 100) / 100 });
  }

  percent(value: number): number {
    return Math.round(value * 100);
  }

  resetAdjustments(): void {
    this.updatePieceView({ brightness: 1, contrast: 1 });
  }

  private updatePieceView(patch: Partial<PieceView>): void {
    const id = this.pieceViewId;
    if (!id) return;
    const next = { ...this.pieceView(), ...patch };
    if (samePieceView(next, this.pieceView())) return;
    this.pieceView.set(next);
    this.store.save(id, next);
  }

  removeKey(action: Action, key: string): void {
    this.settings.keys.update((k) => ({ ...k, [action]: k[action].filter((x) => x !== key) }));
  }

  resetKeys(): void {
    this.settings.keys.set(DEFAULT_KEYS);
  }

  toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else this.enterFullscreen();
  }

  keysFor(action: Action): string[] {
    return this.settings.keys()[action];
  }

  onFullscreenChange(): void {
    this.isFullscreen.set(!!document.fullscreenElement);
  }

  edit(): void {
    void this.router.navigate(['/pieces', this.id()]);
  }

  private enterFullscreen(): void {
    if (!document.fullscreenEnabled || document.fullscreenElement) return;
    document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      .then(() => (this.enteredFullscreen = true))
      .catch(() => undefined); // not allowed without user activation – the button still works
  }

  private hint(text: string): void {
    this.edgeHint.set(text);
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.edgeHint.set(null), 1200);
  }

  // ---- screen wake lock ----------------------------------------------------------

  onVisibilityChange(): void {
    // the browser releases the wake lock whenever the tab is hidden
    if (document.visibilityState === 'visible') void this.requestWakeLock();
  }

  private async requestWakeLock(): Promise<void> {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      // not supported or denied (e.g. battery saver) – the viewer still works
    }
  }
}

function isStale(e: unknown): boolean {
  return e instanceof Error && (e.message === 'stale' || e.message === 'evicted');
}
