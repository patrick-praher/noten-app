/**
 * Annotations (#19): drawings on sheet pages. Coordinates are page units: the whole page
 * (before cropping) is 1000 wide, y runs down in the same unit, so drawings keep their place
 * and size with every zoom, layout and crop.
 */
import { Annotation, AnnotationKind, AnnotationLayer } from '../api';
import type { Crop } from '../shared/view-settings';

export const PAGE_UNITS = 1000;

export type Tool = 'pen' | 'highlighter' | 'eraser' | 'text' | 'stamp';

export const COLORS = ['#1a1a1a', '#d32f2f', '#1565c0', '#2e7d32'] as const;
export const HIGHLIGHT_COLORS = ['#ffeb3b', '#80deea', '#f48fb1', '#a5d6a7'] as const;
export const PEN_WIDTH = 3;
export const HIGHLIGHTER_WIDTH = 22;
export const TEXT_SIZE = 26;
export const STAMP_SIZE = 30;
/** dynamics, articulation, fingerings and bowings – plain text, so they need no music font */
export const STAMPS = ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'sfz', 'cresc.', 'dim.', '>', '∨', '1', '2', '3', '4', '5', '⊓', 'V'] as const;
export const ERASER_RADIUS = 10;

export const DEFAULT_LAYER: AnnotationLayer = { id: 'main', name: $localize`Meine Anmerkungen`, visible: true };

/** Where a page is shown: its box on the screen in CSS pixels. */
export interface PageBox {
  page: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The part of the page in view, in page units (the SVG viewBox). */
export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
  /** page units per CSS pixel */
  scale: number;
}

const NONE: Crop = { top: 0, right: 0, bottom: 0, left: 0 };

export function viewOf(box: Pick<PageBox, 'width' | 'height'>, crop: Crop | null | undefined): View {
  const c = crop ?? NONE;
  const fullWidth = box.width / (1 - c.left - c.right);
  const fullHeight = box.height / (1 - c.top - c.bottom);
  const scale = PAGE_UNITS / fullWidth;
  return {
    x: c.left * PAGE_UNITS,
    y: c.top * fullHeight * scale,
    width: box.width * scale,
    height: box.height * scale,
    scale,
  };
}

export function viewBox(v: View): string {
  return `${r1(v.x)} ${r1(v.y)} ${r1(v.width)} ${r1(v.height)}`;
}

/** A pointer position within the page box (CSS pixels) → page units. */
export function toUnits(v: View, dx: number, dy: number): [number, number] {
  return [r1(v.x + dx * v.scale), r1(v.y + dy * v.scale)];
}

/**
 * Outline of a pen stroke as a filled path: the line is wider where the pen was pressed harder.
 * points: x, y, pressure, …
 */
export function penPath(points: readonly number[], width: number): string {
  const n = Math.floor(points.length / 3);
  if (n === 0) return '';
  const w = (i: number) => (width * (0.35 + 0.9 * (points[i * 3 + 2] ?? 0.5))) / 2;
  if (n === 1) return dot(points[0], points[1], w(0));
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = [points[i * 3], points[i * 3 + 1]];
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    let nx = -(points[b * 3 + 1] - points[a * 3 + 1]);
    let ny = points[b * 3] - points[a * 3];
    const len = Math.hypot(nx, ny) || 1;
    nx = (nx / len) * w(i);
    ny = (ny / len) * w(i);
    left.push(`${r1(x + nx)} ${r1(y + ny)}`);
    right.push(`${r1(x - nx)} ${r1(y - ny)}`);
  }
  const end = w(n - 1);
  const start = w(0);
  return `M${left.join('L')}A${r1(end)} ${r1(end)} 0 0 1 ${right[n - 1]}L${right.reverse().join('L')}A${r1(start)} ${r1(start)} 0 0 1 ${left[0]}Z`;
}

/** Centre line of a highlighter stroke. points: x, y, … */
export function linePath(points: readonly number[]): string {
  if (points.length < 2) return '';
  const parts: string[] = [];
  for (let i = 0; i + 1 < points.length; i += 2) parts.push(`${r1(points[i])} ${r1(points[i + 1])}`);
  if (parts.length === 1) parts.push(parts[0]); // a dot: zero-length line with round caps
  return `M${parts.join('L')}`;
}

function dot(x: number, y: number, radius: number): string {
  return `M${r1(x - radius)} ${r1(y)}a${r1(radius)} ${r1(radius)} 0 1 0 ${r1(radius * 2)} 0a${r1(radius)} ${r1(radius)} 0 1 0 ${r1(-radius * 2)} 0Z`;
}

/** Leaves out points closer than minDistance to the last kept one (the last point stays). */
export function thin(points: readonly number[], stride: 2 | 3, minDistance: number): number[] {
  const out: number[] = [];
  const n = points.length / stride;
  for (let i = 0; i < n; i++) {
    const p = points.slice(i * stride, i * stride + stride);
    const k = out.length - stride;
    if (i > 0 && i < n - 1 && Math.hypot(p[0] - out[k], p[1] - out[k + 1]) < minDistance) continue;
    out.push(...p);
  }
  return out;
}

/** Whether the eraser at x, y (radius r) touches the item. */
export function hits(item: Annotation, x: number, y: number, r: number): boolean {
  if (item.kind === AnnotationKind.PEN || item.kind === AnnotationKind.HIGHLIGHTER) {
    const stride = item.kind === AnnotationKind.PEN ? 3 : 2;
    const pts = item.points ?? [];
    const reach = r + (item.width ?? PEN_WIDTH) / 2;
    if (pts.length === stride) return Math.hypot(pts[0] - x, pts[1] - y) <= reach;
    for (let i = 0; i + stride < pts.length; i += stride) {
      if (segmentDistance(x, y, pts[i], pts[i + 1], pts[i + stride], pts[i + stride + 1]) <= reach) return true;
    }
    return false;
  }
  const b = textBox(item);
  return x >= b.x - r && x <= b.x + b.width + r && y >= b.y - r && y <= b.y + b.height + r;
}

/** Rough box of a text or stamp (no measuring needed for erasing). */
export function textBox(item: Annotation): { x: number; y: number; width: number; height: number } {
  const size = item.width ?? (item.kind === AnnotationKind.STAMP ? STAMP_SIZE : TEXT_SIZE);
  const width = Math.max(1, (item.text ?? '').length) * size * 0.6;
  const x = item.kind === AnnotationKind.STAMP ? (item.x ?? 0) - width / 2 : (item.x ?? 0);
  return { x, y: (item.y ?? 0) - size * 0.8, width, height: size };
}

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Undo and redo of page changes. */
export interface Change {
  page: number;
  before: Annotation[];
  after: Annotation[];
}

export class History {
  private done: Change[] = [];
  private undone: Change[] = [];

  constructor(private readonly limit = 100) {}

  record(change: Change): void {
    this.done.push(change);
    if (this.done.length > this.limit) this.done.shift();
    this.undone = [];
  }

  undo(): Change | undefined {
    const c = this.done.pop();
    if (c) this.undone.push(c);
    return c;
  }

  redo(): Change | undefined {
    const c = this.undone.pop();
    if (c) this.done.push(c);
    return c;
  }

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  clear(): void {
    this.done = [];
    this.undone = [];
  }
}

function r1(v: number): number {
  return Math.round(v * 10) / 10;
}
