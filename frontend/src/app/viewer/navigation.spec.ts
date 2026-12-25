import {
  actionForKey, alignToView, bindKey, DEFAULT_KEYS, fitScale, Layout, neighbourViews, resolveLayout,
  swipeAction, tapZone, turn, visiblePages,
} from './navigation';

const SINGLE: Layout = { pagesPerView: 1, fitWidth: false };
const DOUBLE: Layout = { pagesPerView: 2, fitWidth: false };

describe('viewer navigation', () => {
  it('resolves auto layout from orientation', () => {
    expect(resolveLayout('auto', 800, 1280).pagesPerView).toBe(1);   // portrait tablet
    expect(resolveLayout('auto', 1280, 800).pagesPerView).toBe(2);   // landscape tablet
    expect(resolveLayout('auto', 1000, 950).pagesPerView).toBe(1);   // almost square
    expect(resolveLayout('width', 1280, 800)).toEqual({ pagesPerView: 1, fitWidth: true });
  });

  it('shows spreads starting at even pages', () => {
    expect(visiblePages(0, 5, DOUBLE)).toEqual([0, 1]);
    expect(visiblePages(3, 5, DOUBLE)).toEqual([2, 3]);
    expect(visiblePages(4, 5, DOUBLE)).toEqual([4]);
    expect(visiblePages(3, 5, SINGLE)).toEqual([3]);
    expect(visiblePages(0, 0, SINGLE)).toEqual([]);
  });

  it('keeps the current page when the orientation changes', () => {
    expect(alignToView(3, 6, DOUBLE)).toBe(2);
    expect(alignToView(3, 6, SINGLE)).toBe(3);
    expect(alignToView(10, 6, SINGLE)).toBe(5);   // stored page beyond a shorter file
  });

  it('turns pages and stops at the ends', () => {
    expect(turn(0, 3, SINGLE, 'next')).toBe(1);
    expect(turn(2, 3, SINGLE, 'next')).toBeNull();
    expect(turn(0, 3, SINGLE, 'prev')).toBeNull();
    expect(turn(0, 5, DOUBLE, 'next')).toBe(2);
    expect(turn(3, 5, DOUBLE, 'next')).toBe(4);
    expect(turn(4, 5, DOUBLE, 'next')).toBeNull();
    expect(turn(4, 5, DOUBLE, 'prev')).toBe(2);
  });

  it('lists neighbour views nearest first for pre-rendering', () => {
    expect(neighbourViews(2, 10, SINGLE)).toEqual([[3], [1], [4], [0]]);
    expect(neighbourViews(0, 6, DOUBLE)).toEqual([[2, 3], [4, 5]]);
  });

  it('maps pedal keys and lets the user re-bind them', () => {
    expect(actionForKey('PageDown', DEFAULT_KEYS)).toBe('next');
    expect(actionForKey('ArrowLeft', DEFAULT_KEYS)).toBe('prev');
    expect(actionForKey('a', DEFAULT_KEYS)).toBeNull();

    const b = bindKey(DEFAULT_KEYS, 'prev', 'ArrowDown');
    expect(actionForKey('ArrowDown', b)).toBe('prev');
    expect(b.next).not.toContain('ArrowDown');
    expect(bindKey(b, 'prev', 'ArrowDown').prev.filter((k) => k === 'ArrowDown')).toHaveLength(1);
  });

  it('detects tap zones and swipes', () => {
    expect(tapZone(50, 1000)).toBe('prev');
    expect(tapZone(500, 1000)).toBe('menu');
    expect(tapZone(900, 1000)).toBe('next');
    expect(swipeAction(-120, 10)).toBe('next');
    expect(swipeAction(120, 10)).toBe('prev');
    expect(swipeAction(-30, 0)).toBeNull();     // too short – a tap
    expect(swipeAction(-100, 200)).toBeNull();  // vertical scroll
  });

  it('fits pages into the screen', () => {
    // A4 portrait into a landscape half: height limits
    expect(fitScale(595, 842, 640, 800, false)).toBeCloseTo(800 / 842);
    expect(fitScale(595, 842, 1280, 800, true)).toBeCloseTo(1280 / 595);
  });
});
