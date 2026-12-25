import { describe, expect, it } from 'vitest';
import { DEFAULT_TILE_WIDTH, loadTileWidth, neighbourPage, pinchStep, saveTileWidth, TILE_WIDTHS, zoomStep } from './zoom';

describe('split zoom', () => {
  it('steps through the tile sizes and stops at the ends', () => {
    expect(zoomStep(132, 1)).toBe(180);
    expect(zoomStep(132, -1)).toBe(96);
    expect(zoomStep(96, -1)).toBe(96);
    expect(zoomStep(420, 1)).toBe(420);
    expect(zoomStep(150, 1)).toBe(240); // an odd width snaps to the next step first
    expect(zoomStep(9999, -1)).toBe(320);
  });

  it('turns a pinch into zoom steps', () => {
    expect(pinchStep(100, 130)).toBe(1);
    expect(pinchStep(100, 110)).toBe(0);
    expect(pinchStep(100, 85)).toBe(0);
    expect(pinchStep(100, 75)).toBe(-1);
    expect(pinchStep(0, 75)).toBe(0);
  });

  it('remembers the size and ignores invalid stored values', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(loadTileWidth(storage)).toBe(DEFAULT_TILE_WIDTH);
    saveTileWidth(240, storage);
    expect(loadTileWidth(storage)).toBe(240);
    store.set('notenbank.split.tileWidth', '777');
    expect(loadTileWidth(storage)).toBe(DEFAULT_TILE_WIDTH);
    expect(TILE_WIDTHS).toContain(DEFAULT_TILE_WIDTH);
  });

  it('browses only inside the page range', () => {
    expect(neighbourPage(4, 1, 4, 6)).toBe(5);
    expect(neighbourPage(4, -1, 4, 6)).toBeNull();
    expect(neighbourPage(6, 1, 4, 6)).toBeNull();
  });
});
