import { PageSource, RenderBox } from './page-source';
import { RenderCache } from './render-cache';

const BOX: RenderBox = { width: 600, height: 800, fitWidth: false, dpr: 1 };

/** Fake source that records the render order and resolves on demand. */
function fakeSource() {
  const order: number[] = [];
  const pending: (() => void)[] = [];
  const source = {
    count: 10,
    render: (i: number) => {
      order.push(i);
      return new Promise<HTMLCanvasElement>((resolve) =>
        pending.push(() => resolve(Object.assign(document.createElement('canvas'), { id: `p${i}` }))));
    },
    destroy: () => undefined,
  } as unknown as PageSource;
  const flush = async () => {
    while (pending.length) {
      pending.shift()!();
      await new Promise((r) => setTimeout(r));
    }
  };
  return { source, order, flush };
}

describe('RenderCache', () => {
  it('renders a page only once and serves it from the cache', async () => {
    const { source, order, flush } = fakeSource();
    const cache = new RenderCache(source);
    cache.setBox(BOX);
    const a = cache.get(1);
    const b = cache.get(1);
    await flush();
    expect(await a).toBe(await b);
    expect(order).toEqual([1]);
  });

  it('renders pages to show before pre-rendered neighbours', async () => {
    const { source, order, flush } = fakeSource();
    const cache = new RenderCache(source);
    cache.setBox(BOX);
    cache.prefetch([2, 3, 4]);   // 2 starts immediately, 3 and 4 wait
    const shown = cache.get(7);  // user jumped to page 8
    await flush();
    await shown;
    expect(order).toEqual([2, 7, 3, 4]);
  });

  it('drops rendered pages when the size changes', async () => {
    const { source, order, flush } = fakeSource();
    const cache = new RenderCache(source);
    cache.setBox(BOX);
    const first = cache.get(0);
    await flush();
    await first;
    cache.setBox({ ...BOX, width: 400 });
    const again = cache.get(0);
    await flush();
    await again;
    expect(order).toEqual([0, 0]);
  });

  it('evicts the least recently used pages beyond its capacity', async () => {
    const { source, order, flush } = fakeSource();
    const cache = new RenderCache(source, 2);
    cache.setBox(BOX);
    for (const i of [0, 1, 2]) {
      const p = cache.get(i);
      await flush();
      await p;
    }
    const p = cache.get(0); // evicted → rendered again
    await flush();
    await p;
    expect(order).toEqual([0, 1, 2, 0]);
  });
});
