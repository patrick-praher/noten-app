import { PieceSort } from '../api';
import { isEmptyFilter, normalizeFilter, sameFilter } from './collections';

describe('collections', () => {
  it('ignores empty values and the order of keys', () => {
    expect(normalizeFilter({ q: ' advent ', genre: undefined, favourite: false, tag: '' })).toEqual({ q: 'advent' });
    expect(sameFilter({ genre: 'Jazz', favourite: true }, { favourite: true, genre: 'Jazz', q: '' })).toBe(true);
    expect(sameFilter({ genre: 'Jazz' }, { genre: 'Jazz', sort: PieceSort.TITLE })).toBe(false);
  });

  it('knows an empty search', () => {
    expect(isEmptyFilter({ q: '  ', favourite: false })).toBe(true);
    expect(isEmptyFilter({ played: true })).toBe(false);
  });
});
