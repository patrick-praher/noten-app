import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { Annotation, AnnotationKind } from '../api';
import { NameDialog, NameDialogData } from '../shared/name-dialog';
import type { Crop } from '../shared/view-settings';
import { AnnotationStore } from './annotation-store';
import {
  ERASER_RADIUS, HIGHLIGHTER_WIDTH, hits, linePath, PageBox, PEN_WIDTH, penPath, STAMP_SIZE, TEXT_SIZE, thin, toUnits, View,
  viewBox, viewOf,
} from './annotations';

interface Draft {
  page: number;
  kind: 'pen' | 'highlighter';
  points: number[];
}

interface Erasing {
  page: number;
  before: Annotation[];
  removed: Set<string>;
}

/**
 * The drawings on the shown pages (#19), one SVG per page on top of it. While drawing it takes
 * the pointer: pen and highlighter strokes (with pen pressure), eraser, text and stamps. Once a
 * stylus was used, fingers no longer draw (palm rejection).
 */
@Component({
  selector: 'app-ink-layer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (b of pages(); track b.box.page) {
      <svg class="ink" [class.drawing]="drawing()" [style.left.px]="b.box.left" [style.top.px]="b.box.top"
           [style.width.px]="b.box.width" [style.height.px]="b.box.height" [attr.viewBox]="b.viewBox"
           (pointerdown)="down($event, b.box, b.view)" (pointermove)="move($event, b.box, b.view)"
           (pointerup)="up($event)" (pointercancel)="up($event)" aria-hidden="true">
        @for (a of b.items; track a.id) {
          @switch (a.kind) {
            @case (kinds.PEN) { <path [attr.d]="pen(a)" [attr.fill]="a.color ?? '#1a1a1a'" /> }
            @case (kinds.HIGHLIGHTER) {
              <path [attr.d]="line(a)" fill="none" [attr.stroke]="a.color ?? '#ffeb3b'" [attr.stroke-width]="a.width ?? highlighterWidth"
                    stroke-linecap="round" stroke-linejoin="round" class="highlight" />
            }
            @case (kinds.STAMP) {
              <text [attr.x]="a.x" [attr.y]="a.y" [attr.font-size]="a.width ?? stampSize" [attr.fill]="a.color ?? '#1a1a1a'"
                    text-anchor="middle" class="stamp">{{ a.text }}</text>
            }
            @default {
              <text [attr.x]="a.x" [attr.y]="a.y" [attr.font-size]="a.width ?? textSize" [attr.fill]="a.color ?? '#1a1a1a'">{{ a.text }}</text>
            }
          }
        }
        @if (draft(); as d) {
          @if (d.page === b.box.page) {
            @if (d.kind === 'pen') {
              <path [attr.d]="draftPen(d)" [attr.fill]="store.color()" />
            } @else {
              <path [attr.d]="draftLine(d)" fill="none" [attr.stroke]="store.highlight()" [attr.stroke-width]="highlighterWidth"
                    stroke-linecap="round" stroke-linejoin="round" class="highlight" />
            }
          }
        }
      </svg>
    }
  `,
  styles: `
    :host { position: absolute; top: 0; left: 0; width: 100%; height: 0; pointer-events: none; }
    .ink { position: absolute; overflow: hidden; pointer-events: none; }
    .ink.drawing { pointer-events: auto; touch-action: none; cursor: crosshair; }
    .highlight { mix-blend-mode: multiply; opacity: .6; }
    text { font-family: 'Times New Roman', serif; font-style: italic; font-weight: 600; user-select: none; }
    text.stamp { font-weight: 700; }
  `,
})
export class InkLayer {
  readonly store = inject(AnnotationStore);
  private readonly dialog = inject(MatDialog);

  readonly boxes = input.required<PageBox[]>();
  readonly crop = input<Crop | null | undefined>();
  readonly drawing = input(false);

  readonly kinds = AnnotationKind;
  readonly highlighterWidth = HIGHLIGHTER_WIDTH;
  readonly textSize = TEXT_SIZE;
  readonly stampSize = STAMP_SIZE;

  readonly draft = signal<Draft | null>(null);
  private erasing?: Erasing;
  private pointerId?: number;
  /** a stylus was used: fingers no longer draw */
  private stylus = false;

  readonly pages = computed(() => {
    this.store.pages();
    this.store.shownLayers();
    const crop = this.crop();
    return this.boxes().map((box) => {
      const view = viewOf(box, crop);
      return { box, view, viewBox: viewBox(view), items: this.store.visible(box.page) };
    });
  });

  pen(a: Annotation): string {
    return penPath(a.points ?? [], a.width ?? PEN_WIDTH);
  }

  line(a: Annotation): string {
    return linePath(a.points ?? []);
  }

  draftPen(d: Draft): string {
    return penPath(d.points, PEN_WIDTH);
  }

  draftLine(d: Draft): string {
    return linePath(d.points);
  }

  down(event: PointerEvent, box: PageBox, view: View): void {
    if (!this.drawing()) return;
    event.stopPropagation(); // no page turns while drawing
    if (event.pointerType === 'pen') this.stylus = true;
    if ((this.stylus && event.pointerType === 'touch') || this.pointerId !== undefined || event.button > 0) return;
    const [x, y] = this.at(event, view);
    const tool = this.store.tool();
    if (tool === 'text' || tool === 'stamp') {
      void this.place(box.page, x, y);
      return;
    }
    this.pointerId = event.pointerId;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    if (tool === 'eraser') {
      this.erasing = { page: box.page, before: this.store.pages()[box.page] ?? [], removed: new Set() };
      this.erase(x, y, view);
    } else {
      this.draft.set({ page: box.page, kind: tool, points: tool === 'pen' ? [x, y, pressure(event)] : [x, y] });
    }
  }

  move(event: PointerEvent, box: PageBox, view: View): void {
    if (event.pointerId !== this.pointerId) return;
    event.stopPropagation();
    const events = event.getCoalescedEvents?.() ?? [event];
    const svg = event.currentTarget as Element;
    const rect = svg.getBoundingClientRect();
    if (this.erasing) {
      for (const e of events) this.erase(...toUnits(view, e.clientX - rect.left, e.clientY - rect.top), view);
      return;
    }
    const d = this.draft();
    if (!d || d.page !== box.page) return;
    const pts = [...d.points];
    for (const e of events) {
      const [x, y] = toUnits(view, e.clientX - rect.left, e.clientY - rect.top);
      pts.push(...(d.kind === 'pen' ? [x, y, pressure(e)] : [x, y]));
    }
    this.draft.set({ ...d, points: pts });
  }

  up(event: PointerEvent): void {
    if (event.pointerId !== this.pointerId) return;
    event.stopPropagation();
    this.pointerId = undefined;
    const e = this.erasing;
    if (e) {
      this.erasing = undefined;
      if (e.removed.size) this.store.remove(e.page, e.removed, e.before);
      return;
    }
    const d = this.draft();
    this.draft.set(null);
    if (!d) return;
    if (d.kind === 'pen') {
      this.store.add(d.page, { kind: AnnotationKind.PEN, color: this.store.color(), width: PEN_WIDTH, points: thin(d.points, 3, 1.2) });
    } else {
      this.store.add(d.page, {
        kind: AnnotationKind.HIGHLIGHTER, color: this.store.highlight(), width: HIGHLIGHTER_WIDTH, points: thin(d.points, 2, 2),
      });
    }
  }

  private erase(x: number, y: number, view: View): void {
    const e = this.erasing;
    if (!e) return;
    // at least a finger's width on the screen
    const r = Math.max(ERASER_RADIUS, 12 * view.scale);
    const hit = this.store.visible(e.page).filter((a) => !e.removed.has(a.id) && hits(a, x, y, r));
    if (!hit.length) return;
    for (const a of hit) e.removed.add(a.id);
    this.store.removeQuietly(e.page, new Set(hit.map((a) => a.id)));
  }

  private async place(page: number, x: number, y: number): Promise<void> {
    if (this.store.tool() === 'stamp') {
      this.store.add(page, { kind: AnnotationKind.STAMP, x, y, text: this.store.stamp(), color: this.store.color(), width: STAMP_SIZE });
      return;
    }
    const data: NameDialogData = { title: $localize`Text einfügen`, action: $localize`Einfügen`, placeholder: $localize`z. B. Atmen, langsamer, Solo` };
    const text = await firstValueFrom(this.dialog.open<NameDialog, NameDialogData, string>(NameDialog, { data }).afterClosed());
    if (text?.trim()) this.store.add(page, { kind: AnnotationKind.TEXT, x, y, text: text.trim().slice(0, 200), color: this.store.color(), width: TEXT_SIZE });
  }

  private at(event: PointerEvent, view: View): [number, number] {
    const rect = (event.currentTarget as Element).getBoundingClientRect();
    return toUnits(view, event.clientX - rect.left, event.clientY - rect.top);
  }
}

/** Pen pressure; mouse and finger report 0.5 while pressed (or 0 on some devices). */
function pressure(e: PointerEvent): number {
  const p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
  return Math.round(p * 100) / 100;
}
