import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { SheetFile } from '../api';
import { fitScale } from './navigation';

/** Largest canvas we render (bytes); keeps memory in check on tablets with high pixel density. */
const MAX_CANVAS_PIXELS = 4096 * 4096;

export interface RenderBox {
  width: number;   // CSS pixels available for one page
  height: number;
  fitWidth: boolean;
  dpr: number;
}

/** One page of a piece, either a PDF page or an image file. */
interface PageRef {
  render(box: RenderBox): Promise<HTMLCanvasElement>;
}

/**
 * All pages of a piece across its files (PDFs and images) as one sequence.
 * pdf.js is loaded lazily so it only ends up in the viewer chunk.
 */
export class PageSource {
  private constructor(private readonly pages: PageRef[], private readonly tasks: PDFDocumentLoadingTask[]) {}

  get count(): number {
    return this.pages.length;
  }

  static async load(files: SheetFile[], urlFor: (f: SheetFile) => string): Promise<PageSource> {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

    const pages: PageRef[] = [];
    const tasks: PDFDocumentLoadingTask[] = [];
    for (const f of files) {
      if (f.mimeType === 'application/pdf') {
        const task: PDFDocumentLoadingTask = pdfjs.getDocument({
          url: urlFor(f),
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
          wasmUrl: '/pdfjs/wasm/',
          iccUrl: '/pdfjs/iccs/',
          // the backend serves whole files (ETag-cached); no range requests yet
          disableRange: true,
          disableStream: true,
        });
        tasks.push(task);
        const doc = await task.promise;
        for (let i = 1; i <= doc.numPages; i++) {
          pages.push(new PdfPage(doc, i));
        }
      } else if (f.mimeType.startsWith('image/')) {
        pages.push(new ImagePage(urlFor(f)));
      }
    }
    return new PageSource(pages, tasks);
  }

  render(index: number, box: RenderBox): Promise<HTMLCanvasElement> {
    return this.pages[index].render(box);
  }

  destroy(): void {
    this.tasks.forEach((t) => void t.destroy());
  }
}

class PdfPage implements PageRef {
  private page?: Promise<PDFPageProxy>;

  constructor(private readonly doc: PDFDocumentProxy, private readonly number: number) {}

  async render(box: RenderBox): Promise<HTMLCanvasElement> {
    this.page ??= this.doc.getPage(this.number);
    const page = await this.page;
    const base = page.getViewport({ scale: 1 });
    const cssScale = fitScale(base.width, base.height, box.width, box.height, box.fitWidth);
    const scale = limitScale(cssScale * box.dpr, base.width, base.height);
    const viewport = page.getViewport({ scale });

    const canvas = createCanvas(viewport.width, viewport.height, base.width * cssScale, base.height * cssScale);
    await page.render({ canvas, viewport, background: 'white' }).promise;
    return canvas;
  }
}

class ImagePage implements PageRef {
  private image?: Promise<HTMLImageElement>;

  constructor(private readonly url: string) {}

  async render(box: RenderBox): Promise<HTMLCanvasElement> {
    this.image ??= loadImage(this.url);
    const img = await this.image;
    const cssScale = fitScale(img.naturalWidth, img.naturalHeight, box.width, box.height, box.fitWidth);
    const scale = limitScale(cssScale * box.dpr, img.naturalWidth, img.naturalHeight);
    const canvas = createCanvas(img.naturalWidth * scale, img.naturalHeight * scale,
      img.naturalWidth * cssScale, img.naturalHeight * cssScale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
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
    img.onerror = () => reject(new Error(`Bild konnte nicht geladen werden: ${url}`));
    img.src = url;
  });
}
