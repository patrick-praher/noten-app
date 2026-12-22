import {
  Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChildren,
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
import { DraftPart, fromSuggestions, problem, toggleStart, toRequest, withRanges } from './split-parts';

/** Width of a page tile in CSS pixels */
const TILE_WIDTH = 132;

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
})
export class SplitFile {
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
  readonly suggestions = signal<SplitPart[]>([]);
  readonly keepOriginal = signal(false);
  readonly busy = signal(false);
  readonly problem = computed(() => problem(this.parts()));
  readonly count = computed(() => this.parts().filter((p) => p.include).length);

  private readonly canvases = viewChildren<ElementRef<HTMLCanvasElement>>('thumb');
  private task?: PDFDocumentLoadingTask;
  private doc?: PDFDocumentProxy;
  private readonly rendered = new Set<number>();
  private readonly observer = new IntersectionObserver((entries) => this.onVisible(entries), { rootMargin: '400px' });

  constructor() {
    effect(() => void this.load(this.id(), this.fileId()));
    // observe the page tiles once they are in the DOM
    effect(() => this.canvases().forEach((c) => this.observer.observe(c.nativeElement)));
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
          this.fail('Nur PDF-Dateien können aufgeteilt werden');
          return;
        }
        try {
          this.task = await openPdf(fileUrl(p.id, f.id));
          this.doc = await this.task.promise;
        } catch {
          this.fail('Die PDF konnte nicht geladen werden');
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
      error: () => this.fail('Stück nicht gefunden'),
    });
  }

  toggle(page: number): void {
    this.drafts.update((d) => toggleStart(d, page, this.from()));
  }

  applySuggestions(): void {
    this.drafts.set(fromSuggestions(this.suggestions(), this.from(), `${this.piece()?.title ?? ''} – Anfang`));
  }

  setTitle(firstPage: number, title: string): void {
    this.drafts.update((d) => d.map((p) => (p.firstPage === firstPage ? { ...p, title } : p)));
  }

  setInclude(firstPage: number, include: boolean): void {
    this.drafts.update((d) => d.map((p) => (p.firstPage === firstPage ? { ...p, include } : p)));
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
        this.snack.open(`${created.length} ${created.length === 1 ? 'Stück' : 'Stücke'} erstellt`, undefined, { duration: 3000 });
        this.router.navigate(['/']);
      },
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        this.snack.open(`Fehler: ${(e.error as Problem | undefined)?.detail ?? e.message}`, 'OK', { duration: 8000 });
      },
    });
  }

  private onVisible(entries: IntersectionObserverEntry[]): void {
    for (const e of entries) {
      const canvas = e.target as HTMLCanvasElement;
      const page = Number(canvas.dataset['page']);
      if (e.isIntersecting && !this.rendered.has(page)) {
        this.rendered.add(page);
        this.observer.unobserve(canvas);
        void this.render(canvas, page);
      }
    }
  }

  private async render(canvas: HTMLCanvasElement, number: number): Promise<void> {
    if (!this.doc) return;
    const page = await this.doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const scale = (TILE_WIDTH / base.width) * Math.min(window.devicePixelRatio || 1, 2);
    const viewport = page.getViewport({ scale });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, viewport, background: 'white' }).promise;
  }

  private fail(message: string): void {
    this.snack.open(message, 'OK', { duration: 5000 });
    this.router.navigate(['/']);
  }
}
