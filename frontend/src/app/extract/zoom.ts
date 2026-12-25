/** Page tile sizes of the page selection screen (CSS pixels wide) */
export const TILE_WIDTHS = [96, 132, 180, 240, 320, 420];
export const DEFAULT_TILE_WIDTH = 132;
const STORAGE_KEY = 'notenbank.split.tileWidth';

/** The next size up (+1) or down (−1), staying within the steps. */
export function zoomStep(width: number, delta: number): number {
  let i = TILE_WIDTHS.findIndex((w) => w >= width);
  if (i < 0) i = TILE_WIDTHS.length - 1;
  return TILE_WIDTHS[Math.max(0, Math.min(TILE_WIDTHS.length - 1, i + delta))];
}

/**
 * Zoom steps for a pinch gesture: +1 once the fingers are 25 % further apart than at the
 * start (or the last step), −1 once they are 20 % closer, else 0.
 */
export function pinchStep(startDistance: number, distance: number): number {
  if (startDistance <= 0) return 0;
  const ratio = distance / startDistance;
  return ratio >= 1.25 ? 1 : ratio <= 0.8 ? -1 : 0;
}

export function loadTileWidth(storage: Pick<Storage, 'getItem'> = localStorage): number {
  const stored = Number(storage.getItem(STORAGE_KEY));
  return TILE_WIDTHS.includes(stored) ? stored : DEFAULT_TILE_WIDTH;
}

export function saveTileWidth(width: number, storage: Pick<Storage, 'setItem'> = localStorage): void {
  storage.setItem(STORAGE_KEY, String(width));
}

/** The neighbouring page within from..to, or null at the ends. */
export function neighbourPage(page: number, delta: number, from: number, to: number): number | null {
  const next = page + delta;
  return next < from || next > to ? null : next;
}
