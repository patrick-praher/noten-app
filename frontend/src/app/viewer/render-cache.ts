import { PageSource, RenderBox } from './page-source';

interface Job {
  index: number;
  key: string;
  resolve: (c: HTMLCanvasElement) => void;
  reject: (e: unknown) => void;
}

/**
 * Keeps rendered pages (canvases) for the current render box, so a page turn only has to
 * attach an existing canvas. Renders one page at a time; pages needed for display jump the
 * queue ahead of pre-rendering.
 */
export class RenderCache {
  private readonly canvases = new Map<number, Promise<HTMLCanvasElement>>();
  private readonly jobs: Job[] = [];
  private running = false;
  private box?: RenderBox;
  private boxKey = '';

  constructor(private readonly source: PageSource, private readonly capacity = 10) {}

  /** Changing the box (resize, rotation, display mode) invalidates all rendered pages. */
  setBox(box: RenderBox): void {
    const c = box.crop;
    const crop = c ? `${c.top},${c.right},${c.bottom},${c.left}` : '';
    const turned = [...(box.rotations ?? [])].map(([p, a]) => `${p}:${a}`).join(',');
    const key = `${Math.round(box.width)}x${Math.round(box.height)}@${box.dpr}:${box.fitWidth}:${crop}:${turned}`;
    if (key !== this.boxKey) {
      this.boxKey = key;
      this.box = box;
      this.canvases.clear();
      this.jobs.splice(0).forEach((j) => j.reject(new Error('stale')));
    }
  }

  /** Canvas for a page that is about to be shown (high priority). */
  get(index: number): Promise<HTMLCanvasElement> {
    return this.request(index, true);
  }

  /** Renders pages in the background; errors surface only when the page is shown. */
  prefetch(indices: number[]): void {
    for (const i of indices) {
      if (!this.canvases.has(i)) this.request(i, false).catch(() => undefined);
    }
  }

  private request(index: number, urgent: boolean): Promise<HTMLCanvasElement> {
    const existing = this.canvases.get(index);
    if (existing) {
      // refresh LRU position; move a waiting job to the front if it became urgent
      this.canvases.delete(index);
      this.canvases.set(index, existing);
      if (urgent) {
        const pos = this.jobs.findIndex((j) => j.index === index);
        if (pos > 0) this.jobs.unshift(...this.jobs.splice(pos, 1));
      }
      return existing;
    }
    const key = this.boxKey;
    const promise = new Promise<HTMLCanvasElement>((resolve, reject) => {
      const job: Job = { index, key, resolve, reject };
      if (urgent) this.jobs.unshift(job); else this.jobs.push(job);
    });
    promise.catch(() => {
      if (this.boxKey === key && this.canvases.get(index) === promise) this.canvases.delete(index);
    });
    this.canvases.set(index, promise);
    this.evict();
    void this.work();
    return promise;
  }

  private async work(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      let job: Job | undefined;
      while ((job = this.jobs.shift())) {
        if (job.key !== this.boxKey || !this.box) {
          job.reject(new Error('stale'));
          continue;
        }
        try {
          job.resolve(await this.source.render(job.index, this.box));
        } catch (e) {
          job.reject(e);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private evict(): void {
    while (this.canvases.size > this.capacity) {
      const oldest = this.canvases.keys().next().value as number;
      this.canvases.delete(oldest);
      const pos = this.jobs.findIndex((j) => j.index === oldest);
      if (pos >= 0) this.jobs.splice(pos, 1)[0].reject(new Error('evicted'));
    }
  }
}
