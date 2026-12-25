/**
 * Display adjustments of sheet music pages (#20): white margins found automatically and the
 * half-page view.
 */
import type { Crop } from '../shared/view-settings';

export const MAX_CROP = 0.4;
/** a pixel this dark (0–255) is ink */
const INK = 200;
/** a row or column with less ink than this part of it is noise (scan dust) */
const NOISE = 0.003;
/** space left around the content */
const PADDING = 0.01;

export const NO_CROP: Crop = { top: 0, right: 0, bottom: 0, left: 0 };

export function isCropped(c: Crop | null | undefined): c is Crop {
  return !!c && (c.top > 0 || c.right > 0 || c.bottom > 0 || c.left > 0);
}

/** Margins of one rendered page (RGBA pixels), as parts of its size. */
export function marginsOf(data: Uint8ClampedArray, width: number, height: number): Crop {
  const rows = new Array<number>(height).fill(0);
  const cols = new Array<number>(width).fill(0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < INK && data[i + 3] > 0) {
        rows[y]++;
        cols[x]++;
      }
    }
  }
  const rowMin = Math.max(2, width * NOISE);
  const colMin = Math.max(2, height * NOISE);
  const top = rows.findIndex((n) => n >= rowMin);
  if (top < 0) return NO_CROP; // an empty page: nothing to go by
  const bottom = height - 1 - [...rows].reverse().findIndex((n) => n >= rowMin);
  const left = cols.findIndex((n) => n >= colMin);
  const right = width - 1 - [...cols].reverse().findIndex((n) => n >= colMin);
  const part = (px: number, size: number) => clampCrop(px / size - PADDING);
  return {
    top: part(top, height),
    bottom: part(height - 1 - bottom, height),
    left: part(left, width),
    right: part(width - 1 - right, width),
  };
}

/** For all pages of a piece: the smallest margin of each side, so no page loses content. */
export function commonMargins(margins: Crop[]): Crop {
  if (!margins.length) return NO_CROP;
  const min = (k: keyof Crop) => Math.min(...margins.map((m) => m[k]));
  return { top: min('top'), right: min('right'), bottom: min('bottom'), left: min('left') };
}

export function clampCrop(v: number): number {
  return Math.round(Math.max(0, Math.min(MAX_CROP, v)) * 1000) / 1000;
}

/** The size of a page after cropping (same unit as the input). */
export function croppedSize(width: number, height: number, crop: Crop | null | undefined): { width: number; height: number } {
  if (!isCropped(crop)) return { width, height };
  return { width: width * (1 - crop.left - crop.right), height: height * (1 - crop.top - crop.bottom) };
}

/**
 * Half-page view: the top half of the next page above the bottom half of the current one,
 * divided by a line.
 */
export function halfView(current: HTMLCanvasElement, next: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(current.width, next.width);
  canvas.height = Math.max(current.height, next.height);
  canvas.style.width = current.style.width;
  canvas.style.height = current.style.height;
  canvas.className = 'page half';
  const ctx = canvas.getContext('2d');
  if (!ctx) return current;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const split = Math.round(canvas.height / 2);
  const nextHalf = Math.round(next.height / 2);
  ctx.drawImage(next, 0, 0, next.width, nextHalf, (canvas.width - next.width) / 2, 0, next.width, split);
  const curStart = Math.round(current.height / 2);
  ctx.drawImage(current, 0, curStart, current.width, current.height - curStart,
    (canvas.width - current.width) / 2, split, current.width, canvas.height - split);
  ctx.fillStyle = '#9e9e9e';
  ctx.fillRect(0, split - 1, canvas.width, Math.max(2, Math.round(canvas.height / 400)));
  return canvas;
}
