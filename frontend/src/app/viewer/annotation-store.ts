import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Annotation, AnnotationLayer, AnnotationsService } from '../api';
import { COLORS, DEFAULT_LAYER, History, newId, Tool } from './annotations';

const SAVE_DELAY = 800;

/** The drawings of the open piece (#19): loads them, keeps undo and saves page by page. Provided per viewer. */
@Injectable()
export class AnnotationStore {
  private readonly api = inject(AnnotationsService);
  private pieceId?: string;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private readonly history = new History();

  readonly layers = signal<AnnotationLayer[]>([]);
  readonly pages = signal<Record<number, Annotation[]>>({});
  readonly activeLayer = signal(DEFAULT_LAYER.id);
  readonly tool = signal<Tool>('pen');
  readonly color = signal<string>(COLORS[0]);
  readonly highlight = signal<string>('#ffeb3b');
  readonly stamp = signal('p');
  /** bumps on every change so undo/redo buttons update */
  private readonly version = signal(0);
  readonly canUndo = computed(() => (this.version(), this.history.canUndo));
  readonly canRedo = computed(() => (this.version(), this.history.canRedo));
  /** layers shown (also when none was ever saved: the default layer) */
  readonly shownLayers = computed(() => {
    const layers = this.layers();
    return new Set((layers.length ? layers : [DEFAULT_LAYER]).filter((l) => l.visible).map((l) => l.id));
  });
  readonly hasAny = computed(() => Object.values(this.pages()).some((items) => items.length > 0));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.flush());
  }

  async load(pieceId: string): Promise<void> {
    this.flush();
    this.pieceId = pieceId;
    this.history.clear();
    this.layers.set([]);
    this.pages.set({});
    this.version.update((v) => v + 1);
    try {
      const all = await firstValueFrom(this.api.getAnnotations({ pieceId }));
      if (this.pieceId !== pieceId) return;
      this.layers.set(all.layers);
      this.pages.set(Object.fromEntries(all.pages.map((p) => [p.page, p.items])));
      const first = all.layers.find((l) => l.visible) ?? all.layers[0];
      this.activeLayer.set(first?.id ?? DEFAULT_LAYER.id);
    } catch {
      // none, or offline without a kept copy: start empty
    }
  }

  /** The items of a page that are on shown layers. */
  visible(page: number): Annotation[] {
    const shown = this.shownLayers();
    return (this.pages()[page] ?? []).filter((a) => shown.has(a.layer));
  }

  add(page: number, item: Omit<Annotation, 'id' | 'layer'>): void {
    this.ensureLayer();
    const before = this.pages()[page] ?? [];
    this.change(page, before, [...before, { ...item, id: newId(), layer: this.activeLayer() } as Annotation]);
  }

  /** Removes items (by id) – one undo step for a whole eraser stroke. */
  remove(page: number, ids: ReadonlySet<string>, before?: Annotation[]): void {
    const current = this.pages()[page] ?? [];
    const after = current.filter((a) => !ids.has(a.id));
    if (after.length === current.length && !before) return;
    this.change(page, before ?? current, after);
  }

  /** While erasing: removes without an undo step; finish with remove(page, ids, before). */
  removeQuietly(page: number, ids: ReadonlySet<string>): void {
    this.pages.update((p) => ({ ...p, [page]: (p[page] ?? []).filter((a) => !ids.has(a.id)) }));
  }

  /**
   * Changes the drawings of these pages at once, e.g. when a page is turned (#75). Not an undo
   * step: undo would bring back drawings that no longer fit the page.
   */
  transform(pages: readonly number[], fn: (page: number, item: Annotation) => Annotation): void {
    const current = this.pages();
    const touched = pages.filter((p) => current[p]?.length);
    if (!touched.length) return;
    this.pages.update((all) => ({ ...all, ...Object.fromEntries(touched.map((p) => [p, all[p].map((a) => fn(p, a))])) }));
    this.history.clear();
    this.version.update((v) => v + 1);
    touched.forEach((p) => this.schedule(p));
  }

  undo(): void {
    const c = this.history.undo();
    if (c) this.apply(c.page, c.before);
  }

  redo(): void {
    const c = this.history.redo();
    if (c) this.apply(c.page, c.after);
  }

  // ---- layers --------------------------------------------------------------------

  addLayer(name: string): void {
    const layers = this.layers().length ? this.layers() : [DEFAULT_LAYER];
    const layer = { id: newId(), name, visible: true };
    this.saveLayers([...layers, layer]);
    this.activeLayer.set(layer.id);
  }

  setVisible(id: string, visible: boolean): void {
    this.saveLayers(this.currentLayers().map((l) => (l.id === id ? { ...l, visible } : l)));
  }

  renameLayer(id: string, name: string): void {
    this.saveLayers(this.currentLayers().map((l) => (l.id === id ? { ...l, name } : l)));
  }

  /** Deletes a layer with its drawings (the server does the same). */
  removeLayer(id: string): void {
    const layers = this.currentLayers().filter((l) => l.id !== id);
    if (!layers.length) return;
    this.pages.update((p) => Object.fromEntries(Object.entries(p).map(([k, items]) => [k, items.filter((a) => a.layer !== id)])));
    this.history.clear();
    this.version.update((v) => v + 1);
    this.saveLayers(layers);
    if (this.activeLayer() === id) this.activeLayer.set(layers[0].id);
  }

  currentLayers(): AnnotationLayer[] {
    return this.layers().length ? this.layers() : [DEFAULT_LAYER];
  }

  // ---- internals ---------------------------------------------------------------

  /** Drawing goes to the active layer: it has to be shown, and saved before the first drawing. */
  private ensureLayer(): void {
    const layers = this.currentLayers();
    const active = layers.find((l) => l.id === this.activeLayer()) ?? layers[0];
    this.activeLayer.set(active.id);
    if (!this.layers().length || !active.visible) this.saveLayers(layers.map((l) => (l.id === active.id ? { ...l, visible: true } : l)));
  }

  private change(page: number, before: Annotation[], after: Annotation[]): void {
    this.history.record({ page, before, after });
    this.apply(page, after);
  }

  private apply(page: number, items: Annotation[]): void {
    this.pages.update((p) => ({ ...p, [page]: items }));
    this.version.update((v) => v + 1);
    this.schedule(page);
  }

  private saveLayers(layers: AnnotationLayer[]): void {
    this.layers.set(layers);
    const pieceId = this.pieceId;
    if (!pieceId) return;
    this.api.saveAnnotationLayers({ pieceId, annotationLayer: layers }).subscribe({ error: (e: unknown) => console.error(e) });
  }

  private schedule(page: number): void {
    clearTimeout(this.timers.get(page));
    this.timers.set(page, setTimeout(() => this.save(page), SAVE_DELAY));
  }

  private save(page: number): void {
    this.timers.delete(page);
    const pieceId = this.pieceId;
    if (!pieceId) return;
    const items = this.pages()[page] ?? [];
    this.api.saveAnnotationPage({ pieceId, page, annotationPage: { page, items } }).subscribe({ error: (e: unknown) => console.error(e) });
  }

  flush(): void {
    for (const [page, timer] of [...this.timers]) {
      clearTimeout(timer);
      this.save(page);
    }
  }
}
