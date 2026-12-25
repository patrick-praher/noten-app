/**
 * Pure page-turning logic of the sheet viewer (no DOM), unit tested in navigation.spec.ts.
 */

/** User preference: auto = one page in portrait, two pages in landscape. */
export type DisplayMode = 'auto' | 'single' | 'double' | 'width';

export interface Layout {
  /** pages shown side by side */
  pagesPerView: 1 | 2;
  /** page is scaled to the screen width and scrolled vertically */
  fitWidth: boolean;
}

export type Action = 'next' | 'prev';

/** Landscape if clearly wider than high (avoids flipping on almost square windows). */
export function isLandscape(width: number, height: number): boolean {
  return width > height * 1.15;
}

export function resolveLayout(mode: DisplayMode, width: number, height: number): Layout {
  switch (mode) {
    case 'single':
      return { pagesPerView: 1, fitWidth: false };
    case 'double':
      return { pagesPerView: 2, fitWidth: false };
    case 'width':
      return { pagesPerView: 1, fitWidth: true };
    case 'auto':
      return { pagesPerView: isLandscape(width, height) ? 2 : 1, fitWidth: false };
  }
}

/** First page of the view that contains {@code page}: spreads start at even indices (0|1, 2|3, …). */
export function alignToView(page: number, pageCount: number, layout: Layout): number {
  const p = clamp(page, 0, Math.max(0, pageCount - 1));
  return layout.pagesPerView === 2 ? p - (p % 2) : p;
}

/** Page indices visible when the view starts at {@code first}. */
export function visiblePages(first: number, pageCount: number, layout: Layout): number[] {
  if (pageCount === 0) return [];
  const start = alignToView(first, pageCount, layout);
  const pages = [start];
  if (layout.pagesPerView === 2 && start + 1 < pageCount) pages.push(start + 1);
  return pages;
}

/** First page of the next/previous view, or null at the end/start. */
export function turn(first: number, pageCount: number, layout: Layout, action: Action): number | null {
  const start = alignToView(first, pageCount, layout);
  const step = layout.pagesPerView;
  const target = action === 'next' ? start + step : start - step;
  if (target < 0 || target >= pageCount) return null;
  return target;
}

// ---- half-page turns (#20) ---------------------------------------------------------

/** Half-page turns work in the one-page view; with two pages or page width they are off. */
export function halfPageApplies(layout: Layout): boolean {
  return layout.pagesPerView === 1 && !layout.fitWidth;
}

/** Where the reader is: a page, or (half) the top of the next page over the bottom of this one. */
export interface Position {
  first: number;
  half: boolean;
}

/**
 * Forward: page → half (top of the next page appears, the end of this one stays) → next page.
 * Back always goes to a whole page.
 */
export function turnHalf(pos: Position, pageCount: number, action: Action): Position | null {
  if (action === 'next') {
    if (pos.half) return { first: pos.first + 1, half: false };
    return pos.first + 1 < pageCount ? { first: pos.first, half: true } : null;
  }
  if (pos.half) return { first: pos.first, half: false };
  return pos.first > 0 ? { first: pos.first - 1, half: false } : null;
}

/** The views around the current one, nearest first – these are pre-rendered. */
export function neighbourViews(first: number, pageCount: number, layout: Layout, distance = 2): number[][] {
  const result: number[][] = [];
  let next: number | null = first;
  let prev: number | null = first;
  for (let i = 0; i < distance; i++) {
    next = next === null ? null : turn(next, pageCount, layout, 'next');
    prev = prev === null ? null : turn(prev, pageCount, layout, 'prev');
    if (next !== null) result.push(visiblePages(next, pageCount, layout));
    if (prev !== null) result.push(visiblePages(prev, pageCount, layout));
  }
  return result;
}

// ---- input ------------------------------------------------------------------

export interface KeyBindings {
  next: string[];
  prev: string[];
}

/**
 * Bluetooth page turners (AirTurn, PageFlip, Donner, …) emulate a keyboard; depending on the
 * mode they send arrow keys, PageUp/PageDown or Space.
 */
export const DEFAULT_KEYS: KeyBindings = {
  next: ['PageDown', 'ArrowRight', 'ArrowDown', ' '],
  prev: ['PageUp', 'ArrowLeft', 'ArrowUp'],
};

export function actionForKey(key: string, bindings: KeyBindings): Action | null {
  if (bindings.next.includes(key)) return 'next';
  if (bindings.prev.includes(key)) return 'prev';
  return null;
}

/** Assigns a key to an action and removes it from the other one. */
export function bindKey(bindings: KeyBindings, action: Action, key: string): KeyBindings {
  const other: Action = action === 'next' ? 'prev' : 'next';
  return {
    [action]: bindings[action].includes(key) ? bindings[action] : [...bindings[action], key],
    [other]: bindings[other].filter((k) => k !== key),
  } as unknown as KeyBindings;
}

export function keyLabel(key: string): string {
  const labels: Record<string, string> = {
    ' ': $localize`Leertaste`, ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓',
    PageDown: $localize`Bild ↓`, PageUp: $localize`Bild ↑`, Enter: 'Enter', Backspace: '⌫',

  };
  return labels[key] ?? key;
}

export type TapZone = Action | 'menu';

/** Left 30 % → back, right 30 % → forward, middle → show/hide the toolbar. */
export function tapZone(x: number, width: number): TapZone {
  const rel = x / Math.max(width, 1);
  if (rel < 0.3) return 'prev';
  if (rel > 0.7) return 'next';
  return 'menu';
}

export const SWIPE_MIN_DISTANCE = 60;

/** Horizontal swipe: right-to-left turns forward like a book. */
export function swipeAction(dx: number, dy: number): Action | null {
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx < 0 ? 'next' : 'prev';
}

/** Scale that fits a page into a box; for fit-width only the width counts. */
export function fitScale(pageWidth: number, pageHeight: number, boxWidth: number, boxHeight: number,
                         fitWidth: boolean): number {
  const sx = boxWidth / pageWidth;
  return fitWidth ? sx : Math.min(sx, boxHeight / pageHeight);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}
