import { describe, expect, it } from 'vitest';
import { fromSuggestions, isSkipped, problem, toggleStart, toRequest, withRanges } from './split-parts';
import { pageRange } from '../viewer/page-source';

describe('split parts', () => {
  const start = [{ firstPage: 1, title: 'Book', include: true }];

  it('runs each part up to the next one', () => {
    const parts = toggleStart(toggleStart(start, 5, 1), 3, 1);
    expect(withRanges(parts, 1, 8).map((p) => [p.firstPage, p.lastPage])).toEqual([[1, 2], [3, 4], [5, 8]]);
  });

  it('merges a part back when its start is tapped again', () => {
    const parts = toggleStart(toggleStart(start, 5, 1), 5, 1);
    expect(parts).toEqual(start);
  });

  it('leaves out the pages before the first part when the first page is unselected', () => {
    const parts = withRanges(toggleStart(toggleStart(start, 3, 1), 1, 1), 1, 6);
    expect(parts.map((p) => [p.firstPage, p.lastPage])).toEqual([[3, 6]]);
    expect([1, 2, 3].map((page) => isSkipped(parts, page))).toEqual([true, true, false]);
    expect(isSkipped([], 1)).toBe(true);
    expect(problem(withRanges(toggleStart(start, 1, 1), 1, 6))).toBe('Mindestens ein Stück auswählen');
    // pages before the range of the file are not pages of it
    expect(toggleStart(start, 0, 1)).toEqual(start);
  });

  it('leaves out the pages before the first bookmark', () => {
    const parts = withRanges(fromSuggestions([
      { title: 'Autumn Leaves', firstPage: 3, lastPage: 4 },
      { title: 'Blue Bossa', firstPage: 5, lastPage: 8 },
    ]), 1, 8);
    expect(isSkipped(parts, 2)).toBe(true);
    expect(parts.map((p) => [p.title, p.firstPage, p.lastPage, p.include])).toEqual([
      ['Autumn Leaves', 3, 4, true],
      ['Blue Bossa', 5, 8, true],
    ]);
    expect(toRequest(parts)).toEqual([
      { title: 'Autumn Leaves', firstPage: 3, lastPage: 4 },
      { title: 'Blue Bossa', firstPage: 5, lastPage: 8 },
    ]);
  });

  it('works inside a page range of an already split piece', () => {
    const parts = withRanges(toggleStart([{ firstPage: 4, title: 'A', include: true }], 6, 4), 4, 7);
    expect(parts.map((p) => [p.firstPage, p.lastPage])).toEqual([[4, 5], [6, 7]]);
  });

  it('needs titles for the parts that are taken over', () => {
    const parts = withRanges(toggleStart(start, 3, 1), 1, 4);
    expect(problem(parts)).toBe('Titel für Seite 3 fehlt');
    parts[1].include = false;
    expect(problem(parts)).toBeUndefined();
    parts[0].include = false;
    expect(problem(parts)).toBe('Mindestens ein Stück auswählen');
  });

  it('clamps the page range of a file to the document', () => {
    expect(pageRange({}, 8)).toEqual({ first: 1, last: 8 });
    expect(pageRange({ firstPage: 4, lastPage: 6 }, 8)).toEqual({ first: 4, last: 6 });
    expect(pageRange({ firstPage: 4, lastPage: 20 }, 8)).toEqual({ first: 4, last: 8 });
  });
});
