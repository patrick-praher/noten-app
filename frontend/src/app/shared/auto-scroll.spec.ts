import { TestBed } from '@angular/core/testing';
import { AutoScroll, clampDuration, estimateDuration, formatDuration, lingerAtEnd, scrollStep } from './auto-scroll';

describe('auto-scroll', () => {
  it('estimates the time of a piece', () => {
    expect(estimateDuration({ pages: 3 })).toBe(180);
    // 20 lines of two 4/4 bars at 120 BPM
    expect(estimateDuration({ lines: 20 }, 120, 4)).toBe(80);
    expect(estimateDuration({ lines: 20 })).toBe(180); // no tempo
    expect(estimateDuration({ lines: 1 }, 300, 2)).toBe(10); // at least 10 s
  });

  it('formats and limits the time', () => {
    expect(formatDuration(185)).toBe('3:05');
    expect(formatDuration(59.6)).toBe('1:00');
    expect(clampDuration(1)).toBe(10);
    expect(clampDuration(99999)).toBe(3600);
  });

  it('scrolls the whole way in the given time', () => {
    expect(scrollStep(1200, 60, 1)).toBe(20);
    expect(scrollStep(1200, 60, 0.5)).toBe(10);
    expect(scrollStep(1200, 0, 1)).toBe(0);
  });

  it('stays at the bottom for half a screen, a page that fits for its whole time', () => {
    expect(lingerAtEnd(0, 800, 60)).toBe(60);
    expect(lingerAtEnd(1600, 800, 60)).toBe(15);
    expect(lingerAtEnd(100, 800, 60)).toBe(30); // never more than half the time
  });

  describe('running', () => {
    let frames: FrameRequestCallback[];
    let now: number;
    const run = (ms: number) => {
      for (let t = 0; t < ms; t += 50) {
        now += 50;
        const pending = frames;
        frames = [];
        pending.forEach((f) => f(now));
      }
    };
    const element = (scrollable: number) => {
      const el = { scrollTop: 0, clientHeight: 400, scrollHeight: 400 + scrollable };
      return el as unknown as HTMLElement;
    };

    beforeEach(() => {
      frames = [];
      now = 0;
      vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
      vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('scrolls, pauses and stops at the end', () => {
      const s = TestBed.runInInjectionContext(() => new AutoScroll());
      s.setDuration(10); // 1000 px in 10 s
      const el = element(1000);
      s.start(el);
      run(2000);
      expect(el.scrollTop).toBeGreaterThan(180);
      expect(el.scrollTop).toBeLessThan(220);
      s.pause();
      const at = el.scrollTop;
      run(2000);
      expect(el.scrollTop).toBe(at);
      s.resume();
      run(12000);
      expect(el.scrollTop).toBe(1000);
      expect(s.state()).toBe('off');
    });

    it('lets the viewer go on to the next page at the bottom', () => {
      const s = TestBed.runInInjectionContext(() => new AutoScroll());
      s.setDuration(20);
      let pages = 0;
      const el = element(0); // a page that fits: 10 s each with two pages
      s.start(el, { share: 0.5, onEnd: () => ++pages < 2 && (s.restart(), true) });
      run(9000);
      expect(pages).toBe(0);
      run(2000);
      expect(pages).toBe(1);
      run(10000);
      expect(pages).toBe(2);
      expect(s.state()).toBe('off');
    });
  });
});
