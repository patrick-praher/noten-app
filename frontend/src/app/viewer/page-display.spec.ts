import { commonMargins, croppedSize, isCropped, marginsOf, NO_CROP } from './page-display';
import { turnHalf } from './navigation';

/** A white page of w × h with a black box from (x0, y0) to (x1, y1) inclusive */
function page(w: number, h: number, box?: [number, number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  if (box) {
    const [x0, y0, x1, y1] = box;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
    }
  }
  return data;
}

describe('page display', () => {
  it('finds the white margins around the music, leaving a little space', () => {
    const m = marginsOf(page(100, 200, [20, 40, 89, 179]), 100, 200);
    expect(m.left).toBeCloseTo(0.19);
    expect(m.right).toBeCloseTo(0.09);
    expect(m.top).toBeCloseTo(0.19);
    expect(m.bottom).toBeCloseTo(0.09);
  });

  it('ignores single specks of dust and empty pages', () => {
    const data = page(100, 100, [30, 30, 69, 69]);
    data.fill(0, (2 * 100 + 2) * 4, (2 * 100 + 2) * 4 + 3); // one dark pixel near the corner
    expect(marginsOf(data, 100, 100).top).toBeCloseTo(0.29);
    expect(marginsOf(page(50, 50), 50, 50)).toEqual(NO_CROP);
  });

  it('never cuts more than 40 %', () => {
    expect(marginsOf(page(100, 100, [90, 90, 92, 92]), 100, 100).left).toBe(0.4);
  });

  it('keeps the content of every page', () => {
    expect(commonMargins([
      { top: 0.1, right: 0.05, bottom: 0.2, left: 0.1 },
      { top: 0.05, right: 0.1, bottom: 0.1, left: 0.15 },
    ])).toEqual({ top: 0.05, right: 0.05, bottom: 0.1, left: 0.1 });
    expect(commonMargins([])).toEqual(NO_CROP);
  });

  it('computes the cropped size', () => {
    expect(croppedSize(600, 800, { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 })).toEqual({ width: 480, height: 640 });
    expect(croppedSize(600, 800, NO_CROP)).toEqual({ width: 600, height: 800 });
    expect(isCropped(null)).toBe(false);
  });

  it('turns half pages forward and whole pages back', () => {
    const p = (first: number, half = false) => ({ first, half });
    expect(turnHalf(p(0), 3, 'next')).toEqual(p(0, true));
    expect(turnHalf(p(0, true), 3, 'next')).toEqual(p(1));
    expect(turnHalf(p(2), 3, 'next')).toBeNull();
    expect(turnHalf(p(1, true), 3, 'prev')).toEqual(p(1));
    expect(turnHalf(p(1), 3, 'prev')).toEqual(p(0));
    expect(turnHalf(p(0), 3, 'prev')).toBeNull();
  });
});
