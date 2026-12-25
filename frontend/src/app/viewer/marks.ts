/**
 * Bookmarks and jump marks (#21): positions on the page and which jump the pedal takes.
 * Positions are parts of the whole page; the display may be cropped (#20).
 */
import { Bookmark, LinkPoint } from '../api';
import type { Crop } from '../shared/view-settings';

export interface Point {
  x: number;
  y: number;
}

/** A point on the shown (cropped) page → on the whole page. */
export function toPage(shown: Point, crop: Crop | null | undefined): Point {
  if (!crop) return round(shown);
  return round({
    x: crop.left + shown.x * (1 - crop.left - crop.right),
    y: crop.top + shown.y * (1 - crop.top - crop.bottom),
  });
}

/** A point on the whole page → on the shown page; null when it was cropped away. */
export function toShown(page: Point, crop: Crop | null | undefined): Point | null {
  if (!crop) return page;
  const x = (page.x - crop.left) / (1 - crop.left - crop.right);
  const y = (page.y - crop.top) / (1 - crop.top - crop.bottom);
  return x < 0 || x > 1 || y < 0 || y > 1 ? null : { x, y };
}

/**
 * The jump the pedal takes when leaving these pages forward: a mark on them whose pass has
 * come (the page was left forward pass − 1 times before), the first page and topmost first.
 */
export function pedalJump(links: LinkPoint[], pages: number[], passes: ReadonlyMap<number, number>): number {
  let best = -1;
  links.forEach((l, i) => {
    if (!pages.includes(l.page) || (passes.get(l.page) ?? 0) + 1 !== (l.pass ?? 1)) return;
    const b = links[best];
    if (best < 0 || l.page < b.page || (l.page === b.page && l.y < b.y)) best = i;
  });
  return best;
}

/** Counts that these pages were left forward. */
export function leave(passes: Map<number, number>, pages: number[]): void {
  for (const p of pages) passes.set(p, (passes.get(p) ?? 0) + 1);
}

export function sortBookmarks(list: Bookmark[]): Bookmark[] {
  return [...list].sort((a, b) => a.page - b.page || a.name.localeCompare(b.name));
}

function round(p: Point): Point {
  const r = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000;
  return { x: r(p.x), y: r(p.y) };
}
