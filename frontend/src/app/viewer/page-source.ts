import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { SheetFile } from '../api';
import { fitScale } from './navigation';
import type { Crop } from '../shared/view-settings';
import { croppedSize, isCropped } from './page-display';
import { loadBytes, offlineObjectUrl } from '../shared/offline';
import { Angle, Rotations, turnedSize } from './rotation';

/** Largest canvas we render (bytes); keeps memory in check on tablets with high pixel density. */
const MAX_CANVAS_PIXELS = 4096 * 4096;

export interface RenderBox {
  width: number;   // CSS pixels available for one page
  height: number;
  fitWidth: boolean;
  dpr: number;
  /** margins cut off (#20), of the turned page */
  crop?: Crop | null;
  /** pages shown turned (#75) */
  rotations?: Rotations;
}

/** One page of a piece, either a PDF page or an image file. */
interface PageRef {
  render(box: RenderBox, angle: Angle): Promise<HTMLCanvasElement>;
  /** size as stored (not turned), in any unit */
  size(): Promise<{ width: number; height: number }>;
}

/** All pages of a piece across its files (PDFs and images) as one sequence. */
export class PageSource {
  private constructor(private readonly pages: PageRef[], private readonly tasks: PDFDocumentLoadingTask[]) {}

  get count(): number {
    return this.pages.length;
  }

  static async load(files: SheetFile[], urlFor: (f: SheetFile) => string): Promise<PageSource> {
    const pages: PageRef[] = [];
    const tasks: PDFDocumentLoadingTask[] = [];
    for (const f of files) {
      if (f.mimeType === 'application/pdf') {
        const task = await openPdf(urlFor(f));
        tasks.push(task);
        const doc = await task.promise;
        // a piece split from a songbook shows only its page range
        const { first, last } = pageRange(f, doc.numPages);
        for (let i = first; i <= last; i++) {
          pages.push(new PdfPage(doc, i));
        }
      } else if (f.mimeType.startsWith('image/')) {
        pages.push(new ImagePage(urlFor(f)));
      }
    }
    return new PageSource(pages, tasks);
  }

  render(index: number, box: RenderBox): Promise<HTMLCanvasElement> {
    return this.pages[index].render(box, box.rotations?.get(index) ?? 0);
  }

  /** Height / width of a page as stored, before it is turned. */
  async aspect(index: number): Promise<number> {
    const { width, height } = await this.pages[index].size();
    return height / width;
  }

  destroy(): void {
    this.tasks.forEach((t) => void t.destroy());
  }
}

/** Starts loading a PDF with pdf.js (loaded lazily, so it only ends up in the chunks that need it). */
export async function openPdf(url: string): Promise<PDFDocumentLoadingTask> {
  const [pdfjs, data] = await Promise.all([import('pdfjs-dist'), loadBytes(url)]);
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  return pdfjs.getDocument({
    // fetched here, so a file kept for offline use (#28) can stand in when there is no network
    data,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    iccUrl: '/pdfjs/iccs/',
  });
}

/** Pages of the document a file shows (1-based, inclusive), clamped to the document. */
export function pageRange(f: Pick<SheetFile, 'firstPage' | 'lastPage'>, numPages: number): { first: number; last: number } {
  const first = Math.min(Math.max(f.firstPage ?? 1, 1), numPages);
  const last = Math.min(Math.max(f.lastPage ?? numPages, first), numPages);
  return { first, last };
}

class PdfPage implements PageRef {
  private page?: Promise<PDFPageProxy>;

  constructor(private readonly doc: PDFDocumentProxy, private readonly number: number) {}

  async size(): Promise<{ width: number; height: number }> {
    this.page ??= this.doc.getPage(this.number);
    const { width, height } = (await this.page).getViewport({ scale: 1 });
    return { width, height };
  }

  async render(box: RenderBox, angle: Angle): Promise<HTMLCanvasElement> {
    this.page ??= this.doc.getPage(this.number);
    const page = await this.page;
    // pdf.js turns the page (on top of the turn stored in the PDF) and swaps width and height
    const rotation = (page.rotate + angle) % 360;
    const base = page.getViewport({ scale: 1, rotation });
    const crop = isCropped(box.crop) ? box.crop : null;
    const shown = croppedSize(base.width, base.height, crop);
    const cssScale = fitScale(shown.width, shown.height, box.width, box.height, box.fitWidth);
    const scale = limitScale(cssScale * box.dpr, shown.width, shown.height);
    // the viewport is moved so that the cropped area starts at the canvas origin
    const viewport = page.getViewport({
      scale,
      rotation,
      offsetX: crop ? -crop.left * base.width * scale : 0,
      offsetY: crop ? -crop.top * base.height * scale : 0,
    });

    const canvas = createCanvas(shown.width * scale, shown.height * scale, shown.width * cssScale, shown.height * cssScale);
    await page.render({ canvas, viewport, background: 'white' }).promise;
    return canvas;
  }
}

class ImagePage implements PageRef {
  private image?: Promise<HTMLImageElement>;

  constructor(private readonly url: string) {}

  async size(): Promise<{ width: number; height: number }> {
    this.image ??= loadImage(this.url);
    const img = await this.image;
    return { width: img.naturalWidth, height: img.naturalHeight };
  }

  async render(box: RenderBox, angle: Angle): Promise<HTMLCanvasElement> {
    this.image ??= loadImage(this.url);
    const img = await this.image;
    const turned = turnedSize(img.naturalWidth, img.naturalHeight, angle);
    const crop = isCropped(box.crop) ? box.crop : null;
    const shown = croppedSize(turned.width, turned.height, crop);
    const cssScale = fitScale(shown.width, shown.height, box.width, box.height, box.fitWidth);
    const scale = limitScale(cssScale * box.dpr, shown.width, shown.height);
    const canvas = createCanvas(shown.width * scale, shown.height * scale, shown.width * cssScale, shown.height * cssScale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    // the turned image at this scale, moved so that the cropped area starts at the origin
    ctx.scale(scale, scale);
    ctx.translate(-(crop?.left ?? 0) * turned.width, -(crop?.top ?? 0) * turned.height);
    ctx.translate(turned.width / 2, turned.height / 2);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    return canvas;
  }
}

function limitScale(scale: number, width: number, height: number): number {
  const pixels = width * scale * height * scale;
  return pixels > MAX_CANVAS_PIXELS ? scale * Math.sqrt(MAX_CANVAS_PIXELS / pixels) : scale;
}

function createCanvas(width: number, height: number, cssWidth: number, cssHeight: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(width));
  canvas.height = Math.max(1, Math.floor(height));
  canvas.style.width = `${Math.floor(cssWidth)}px`;
  canvas.style.height = `${Math.floor(cssHeight)}px`;
  canvas.className = 'page';
  return canvas;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => void offlineObjectUrl(url).then((kept) => {
      // without network: the copy kept for offline use (#28)
      if (kept && img.src !== kept) img.src = kept;
      else reject(new Error($localize`Bild konnte nicht geladen werden: ${url}:url:`));
    });
    img.src = url;
  });
}
