import { allPages, describePages, togglePage } from './selection';

describe('page selection', () => {
  it('marks and unmarks a page without changing the old set', () => {
    const empty = new Set<number>();
    const one = togglePage(empty, 3);
    expect([...one]).toEqual([3]);
    expect(empty.size).toBe(0);
    expect(togglePage(one, 3).size).toBe(0);
  });

  it('describes the pages as sorted ranges', () => {
    expect(describePages(new Set([7, 2, 5, 6, 9]))).toBe('2, 5–7, 9');
    expect(describePages(new Set([4]))).toBe('4');
    expect(describePages(new Set())).toBe('');
  });

  it('selects all pages of the file', () => {
    expect([...allPages(3, 6)]).toEqual([3, 4, 5, 6]);
    expect(allPages(5, 4).size).toBe(0);
  });
});
