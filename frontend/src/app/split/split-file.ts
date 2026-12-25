import {
  Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild, viewChildren,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { FilesService, Piece, PiecesService, Problem, SheetFile, SplitPart } from '../api';
import { fileUrl } from '../shared/urls';
import { openPdf, pageRange } from '../viewer/page-source';
import { DraftPart, fromSuggestions, isSkipped, problem, toggleStart, toRequest, withRanges } from './split-parts';
import { loadTileWidth, neighbourPage, pinchStep, saveTileWidth, TILE_WIDTHS, zoomStep } from './zoom';

/** Holding a page this long opens it large */
const LONG_PRESS_MS = 500;

/**
 * Splits a songbook PDF into pieces: tap the page where a new piece starts, give each part a
 * title, or take the parts over from the PDF's bookmarks.
 */
@Component({
  selector: 'app-split-file',
  imports: [
    RouterLink, FormsModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressBarModule, MatSnackBarModule,
  ],
  templateUrl: './split-file.html',
  styleUrl: './split-file.scss',
  host: { '(document:keydown)': 'onKey($event)' },
})
export class SplitFile {
  readonly magnifyLabel = (page: number) => $localize`Seite ${page}:page: groß anzeigen`;
  readonly includeLabel = (n: number) => $localize`Stück ${n}:part: übernehmen`;
  readonly pageLabel = (page: number) => $localize`Seite ${page}:page:`;
  private readonly piecesApi = inject(PiecesService);
  private readonly filesApi = inject(FilesService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  /** Route parameters */
  readonly id = input.required<string>();
  readonly fileId = input.required<string>();

  readonly piece = signal<Piece | undefined>(undefined);
  readonly file = signal<SheetFile | undefined>(undefined);
  readonly from = signal(1);
  readonly to = signal(1);
  readonly pages = computed(() => Array.from({ length: this.to() - this.from() + 1 }, (_, i) => this.from() + i));
  readonly drafts = signal<DraftPart[]>([]);
  readonly parts = computed(() => withRanges(this.drafts(), this.from(), this.to()));
  readonly starts = computed(() => new Map(this.parts().map((p, i) => [p.firstPage, i + 1])));
  /** pages before the first part: not taken over */
  readonly skipped = computed(() => (page: number) => isSkipped(this.parts(), page));
  readonly suggestions = signal<SplitPart[]>([]);
  /** the original stays by default: deleting it is a choice */
  readonly keepOriginal = signal(true);
  readonly busy = signal(false);
  readonly problem = computed(() => problem(this.parts()));
  readonly count = computed(() => this.parts().filter((p) => p.include).length);

  /** Width of a page tile in CSS pixels, adjustable and remembered on the device */
  readonly tileWidth = signal(loadTileWidth());
  readonly minZoom = computed(() => this.tileWidth() === TILE_WIDTHS[0]);
  readonly maxZoom = computed(() => this.tileWidth() === TILE_WIDTHS[TILE_WIDTHS.length - 1]);
  /** Page shown large, or null */
  readonly largePage = signal<number | null>(null);

  private readonly canvases = viewChildren<ElementRef<HTMLCanvasElement>>('thumb');
  private readonly largeCanvas = viewChild<ElementRef<HTMLCanvasElement>>('large');
  private task?: PDFDocumentLoadingTask;
  private doc?: PDFDocumentProxy;
  /** page → width in device pixels it is rendered at */
  private readonly rendered = new Map<number, number>();
  private readonly observer = new IntersectionObserver((entries) => this.onVisible(entries), { rootMargin: '400px' });

  private press?: { page: number; x: number; y: number; timer: ReturnType<typeof setTimeout> };
  private suppressClick = false;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchStart = 0;

  constructor() {
    effect(() => void this.load(this.id(), this.fileId()));
    // observe the page tiles once they are in the DOM, again after zooming: sharper renders are needed
    effect(() => {
      const canvases = this.canvases();
      saveTileWidth(this.tileWidth());
      for (const c of canvases) {
        this.observer.unobserve(c.nativeElement);
        this.observer.observe(c.nativeElement);
      }
    });
    effect(() => {
      const page = this.largePage();
      const canvas = this.largeCanvas()?.nativeElement;
      if (page !== null && canvas) untracked(() => void this.renderLarge(canvas, page));
    });
    inject(DestroyRef).onDestroy(() => {
      this.observer.disconnect();
      void this.task?.destroy();
    });
  }

  private async load(pieceId: string, fileId: string): Promise<void> {
    this.piecesApi.getPiece({ pieceId }).subscribe({
      next: async (p) => {
        const f = p.files.find((x) => x.id === fileId);
        if (!f || f.mimeType !== 'application/pdf') {
          this.fail($localize`Nur PDF-Dateien können aufgeteilt werden`);
          return;
        }
        try {
          this.task = await openPdf(fileUrl(p.id, f.id));
          this.doc = await this.task.promise;
        } catch {
          this.fail($localize`Die PDF konnte nicht geladen werden`);
          return;
        }
        // the page tiles appear with the piece – only once the document can render them
        this.piece.set(p);
        this.file.set(f);
        const { first, last } = pageRange(f, this.doc.numPages);
        this.from.set(first);
        this.to.set(last);
        this.drafts.set([{ firstPage: first, title: p.title, include: true }]);
        this.filesApi.getSplitSuggestions({ pieceId: p.id, fileId: f.id }).subscribe((s) => {
          this.suggestions.set(s);
          if (s.length > 1) this.applySuggestions();
        });
      },
      error: () => this.fail($localize`Stück nicht gefunden`),
    });
  }

  tileLabel(page: number): string {
    const n = this.starts().get(page);
    if (n) return $localize`Seite ${page}:page:, Beginn von Stück ${n}:part:`;
    return this.skipped()(page) ? $localize`Seite ${page}:page:, wird nicht übernommen` : $localize`Seite ${page}:page:`;
  }

  toggle(page: number): void {

    this.drafts.update((d) => toggleStart(d, page, this.from()));
  }

  applySuggestions(): void {
    this.drafts.set(fromSuggestions(this.suggestions()));
  }

  setTitle(firstPage: number, title: string): void {
    this.drafts.update((d) => d.map((p) => (p.firstPage === firstPage ? { ...p, title } : p)));
  }

  setInclude(firstPage: number, include: boolean): void {
    this.drafts.update((d) => d.map((p) => (p.firstPage === firstPage ? { ...p, include } : p)));
  }

  zoom(delta: number): void {
    this.tileWidth.update((w) => zoomStep(w, delta));
  }

  // ---- tapping, long press and the large view ----------------------------------

  onTileClick(page: number): void {
    if (this.suppressClick) {
      this.suppressClick = false; // the long press already opened the page
      return;
    }
    this.toggle(page);
  }

  onTileDown(event: PointerEvent, page: number): void {
    if (!event.isPrimary) return;
    this.cancelPress();
    this.press = {
      page, x: event.clientX, y: event.clientY,
      timer: setTimeout(() => {
        this.suppressClick = true;
        this.press = undefined;
        this.largePage.set(page);
      }, LONG_PRESS_MS),
    };
  }

  onTileMove(event: PointerEvent): void {
    if (this.press && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > 10) this.cancelPress();
  }

  cancelPress(): void {
    if (this.press) clearTimeout(this.press.timer);
    this.press = undefined;
  }

  open(page: number): void {
    this.largePage.set(page);
  }

  close(): void {
    this.largePage.set(null);
  }

  browse(delta: number): void {
    const page = this.largePage();
    if (page === null) return;
    const next = neighbourPage(page, delta, this.from(), this.to());
    if (next !== null) this.largePage.set(next);
  }

  hasNeighbour(delta: number): boolean {
    const page = this.largePage();
    return page !== null && neighbourPage(page, delta, this.from(), this.to()) !== null;
  }

  onKey(event: KeyboardEvent): void {
    if (this.largePage() === null) return;
    const actions: Record<string, () => void> = {
      Escape: () => this.close(), ArrowLeft: () => this.browse(-1), ArrowRight: () => this.browse(1),
      PageUp: () => this.browse(-1), PageDown: () => this.browse(1),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  }

  // ---- pinch and Ctrl + wheel on the page grid ---------------------------------

  onGridPointerDown(event: PointerEvent): void {
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) {
      this.cancelPress();
      this.pinchStart = this.pinchDistance();
    }
  }

  onGridPointerMove(event: PointerEvent): void {
    if (!this.pointers.has(event.pointerId)) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size !== 2) return;
    const distance = this.pinchDistance();
    const step = pinchStep(this.pinchStart, distance);
    if (step) {
      this.zoom(step);
      this.pinchStart = distance;
      this.suppressClick = true; // lifting the fingers must not mark a page
    }
  }

  onGridPointerUp(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinchStart = 0;
    if (this.pointers.size === 0 && this.suppressClick && !this.press) {
      // reset after the click that follows the gesture
      setTimeout(() => (this.suppressClick = false), 0);
    }
  }

  onWheel(event: WheelEvent): void {
    // trackpad pinch and Ctrl + mouse wheel arrive as wheel events with ctrlKey
    if (!event.ctrlKey) return;
    event.preventDefault();
    if (Math.abs(event.deltaY) >= 4) this.zoom(event.deltaY < 0 ? 1 : -1);
  }

  private pinchDistance(): number {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  scrollTo(page: number): void {
    document.getElementById(`page-${page}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  split(): void {
    const p = this.piece();
    const f = this.file();
    if (!p || !f || this.problem()) return;
    this.busy.set(true);
    this.filesApi.splitFile({
      pieceId: p.id,
      fileId: f.id,
      splitRequest: { parts: toRequest(this.parts()), keepOriginal: this.keepOriginal() },
    }).subscribe({
      next: (created) => {
        this.snack.open(created.length === 1 ? $localize`1 Stück erstellt` : $localize`${created.length}:count: Stücke erstellt`, undefined, { duration: 3000 });
        this.router.navigate(['/']);
      },
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        this.snack.open($localize`Fehler: ${(e.error as Problem | undefined)?.detail ?? e.message}:detail:`, 'OK', { duration: 8000 });
      },
    });
  }

  private onVisible(entries: IntersectionObserverEntry[]): void {
    for (const e of entries) {
      const canvas = e.target as HTMLCanvasElement;
      const page = Number(canvas.dataset['page']);
      if (!e.isIntersecting) continue;
      this.observer.unobserve(canvas);
      const width = this.renderWidth();
      if ((this.rendered.get(page) ?? 0) < width) {
        this.rendered.set(page, width);
        void this.render(canvas, page, width);
      }
    }
  }

  /** Width in device pixels a tile needs to look sharp */
  private renderWidth(): number {
    return Math.round(this.tileWidth() * Math.min(window.devicePixelRatio || 1, 2));
  }

  /** Renders off-screen first, so a tile keeps its old picture until the sharper one is ready. */
  private async render(canvas: HTMLCanvasElement, number: number, width: number): Promise<void> {
    if (!this.doc) return;
    const page = await this.doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / base.width });
    const buffer = document.createElement('canvas');
    buffer.width = Math.floor(viewport.width);
    buffer.height = Math.floor(viewport.height);
    await page.render({ canvas: buffer, viewport, background: 'white' }).promise;
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    canvas.getContext('2d')!.drawImage(buffer, 0, 0);
  }

  private async renderLarge(canvas: HTMLCanvasElement, number: number): Promise<void> {
    if (!this.doc) return;
    const page = await this.doc.getPage(number);
    if (this.largePage() !== number) return; // browsed on in the meantime
    const base = page.getViewport({ scale: 1 });
    // the space inside the padding of the page area
    const area = canvas.parentElement!;
    const style = getComputedStyle(area);
    const width = area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = area.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const css = Math.min(width / base.width, height / base.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewport = page.getViewport({ scale: css * dpr });
    const buffer = document.createElement('canvas');
    buffer.width = Math.floor(viewport.width);
    buffer.height = Math.floor(viewport.height);
    await page.render({ canvas: buffer, viewport, background: 'white' }).promise;
    if (this.largePage() !== number) return;
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    canvas.style.width = `${Math.floor(base.width * css)}px`;
    canvas.style.height = `${Math.floor(base.height * css)}px`;
    canvas.getContext('2d')!.drawImage(buffer, 0, 0);
  }

  private fail(message: string): void {
    this.snack.open(message, 'OK', { duration: 5000 });
    this.router.navigate(['/']);
  }
}
