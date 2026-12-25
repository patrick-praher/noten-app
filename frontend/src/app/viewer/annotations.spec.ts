import { AnnotationKind } from '../api';
import { hits, History, linePath, penPath, thin, toUnits, viewOf } from './annotations';

describe('annotations', () => {
  it('maps the shown page to page units, also when cropped', () => {
    // A4-like page shown 500 px wide, not cropped
    const v = viewOf({ width: 500, height: 707 }, null);
    expect(v.scale).toBe(2);
    expect([v.x, v.y, v.width, v.height]).toEqual([0, 0, 1000, 1414]);
    expect(toUnits(v, 250, 100)).toEqual([500, 200]);

    // 10 % cut off left and top: the visible part starts there, a point keeps its page position
    const c = viewOf({ width: 450, height: 636.3 }, { top: 0.1, right: 0, bottom: 0, left: 0.1 });
    expect(c.scale).toBeCloseTo(2);
    expect(c.x).toBeCloseTo(100);
    expect(c.y).toBeCloseTo(141.4, 0);
    const [x, y] = toUnits(c, 200, 29.3);
    expect(x).toBeCloseTo(500, 0);
    expect(y).toBeCloseTo(200, 0);
  });

  it('draws pen strokes wider where pressed harder', () => {
    const light = penPath([0, 0, 0.1, 100, 0, 0.1], 4);
    const hard = penPath([0, 0, 1, 100, 0, 1], 4);
    const halfWidth = (d: string) => Math.abs(Number(/^M[\d.-]+ ([\d.-]+)/.exec(d)?.[1]));
    expect(halfWidth(hard)).toBeGreaterThan(halfWidth(light));
    expect(penPath([5, 5, 0.5], 4)).toContain('a'); // a single tap is a dot
    expect(penPath([], 4)).toBe('');
    expect(linePath([1, 2, 3, 4])).toBe('M1 2L3 4');
  });

  it('thins out points but keeps the ends', () => {
    expect(thin([0, 0, 0.5, 0.2, 0, 0.5, 0.4, 0, 0.5, 5, 0, 0.5], 3, 1)).toEqual([0, 0, 0.5, 5, 0, 0.5]);
    expect(thin([0, 0, 10, 0], 2, 1)).toEqual([0, 0, 10, 0]);
  });

  it('finds what the eraser touches', () => {
    const stroke = { id: 'a', layer: 'l', kind: AnnotationKind.PEN, width: 2, points: [0, 0, 0.5, 100, 0, 0.5] };
    expect(hits(stroke, 50, 5, 5)).toBe(true);
    expect(hits(stroke, 50, 20, 5)).toBe(false);
    expect(hits(stroke, 108, 0, 5)).toBe(false);
    const stamp = { id: 'b', layer: 'l', kind: AnnotationKind.STAMP, x: 200, y: 200, width: 30, text: 'ff' };
    expect(hits(stamp, 200, 190, 2)).toBe(true);
    expect(hits(stamp, 200, 260, 2)).toBe(false);
  });

  it('undoes and redoes page changes', () => {
    const h = new History(2);
    h.record({ page: 0, before: [], after: [] });
    h.record({ page: 1, before: [], after: [] });
    h.record({ page: 2, before: [], after: [] });
    expect(h.undo()?.page).toBe(2);
    expect(h.undo()?.page).toBe(1);
    expect(h.canUndo).toBe(false); // the oldest fell out
    expect(h.redo()?.page).toBe(1);
    h.record({ page: 5, before: [], after: [] });
    expect(h.canRedo).toBe(false);
  });
});
