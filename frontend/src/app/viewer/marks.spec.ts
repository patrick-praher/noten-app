import { LinkPoint } from '../api';
import { leave, pedalJump, sortBookmarks, toPage, toShown } from './marks';

const link = (page: number, y: number, targetPage: number, pass?: number): LinkPoint => ({ page, x: 0.5, y, targetPage, targetY: 0, pass });

describe('marks', () => {
  const crop = { top: 0.1, right: 0.2, bottom: 0.1, left: 0.2 };

  it('converts between the shown and the whole page', () => {
    expect(toPage({ x: 0.5, y: 0.5 }, crop)).toEqual({ x: 0.5, y: 0.5 });
    expect(toPage({ x: 0, y: 1 }, crop)).toEqual({ x: 0.2, y: 0.9 });
    expect(toShown({ x: 0.2, y: 0.9 }, crop)).toEqual({ x: 0, y: 1 });
    expect(toShown({ x: 0.1, y: 0.5 }, crop)).toBeNull(); // cropped away
    expect(toShown({ x: 0.1, y: 0.5 }, null)).toEqual({ x: 0.1, y: 0.5 });
  });

  it('follows D.S. al Coda with the pedal', () => {
    // page 2: "To Coda" in the middle (second time), D.S. at the end (first time); coda on page 4
    const links = [link(2, 0.5, 4, 2), link(2, 0.9, 0)];
    const passes = new Map<number, number>();
    expect(pedalJump(links, [0], passes)).toBe(-1);
    expect(pedalJump(links, [2], passes)).toBe(1); // first time: D.S.
    leave(passes, [2]);
    expect(pedalJump(links, [2], passes)).toBe(0); // second time: to the coda
    leave(passes, [2]);
    expect(pedalJump(links, [2], passes)).toBe(-1); // third time: just turn
  });

  it('takes the first page and the topmost mark of a two-page view', () => {
    const links = [link(3, 0.2, 0), link(2, 0.8, 0), link(2, 0.3, 1)];
    expect(pedalJump(links, [2, 3], new Map())).toBe(2);
  });

  it('sorts bookmarks by page', () => {
    expect(sortBookmarks([{ name: 'Coda', page: 5 }, { name: 'Trio', page: 2 }]).map((b) => b.name)).toEqual(['Trio', 'Coda']);
  });
});
