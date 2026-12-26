// Owns turning the owner's menu PDF into the same throwaway reading copies a photo gets (ai-reading-copy.ts), so the AI reads a PDF page like a menu
// photo: each page is drawn in the owner's browser at the AI long-side limit and encoded as a JPEG of at most AI_IMAGE_MAX_BYTES, then sent through the
// photo path of the menu route (the rule-based pdfText path stays as the fallback when the browser cannot render). pdf.js (pdfjs-dist) is loaded only
// here and only when a PDF is chosen, so no other screen pays for it. At most AI_PDF_MAX_PAGES pages; the rest are reported, not read. Nothing is stored or uploaded here.
import { AI_IMAGE_MAX_SIDE } from "../domain/ai-image-limits";
import { makeAiReadingCopy, type AiReadingCopy } from "./ai-reading-copy";

export const AI_PDF_MAX_PAGES = 20;

// pdf.js places every letter itself, and a canvas takes its writing direction from the page it is on: on an Arabic screen each letter would be drawn
// to the left of its place and the menu would reach the reader garbled. Every canvas pdf.js draws on is told to go left to right.
type Surface = { canvas: HTMLCanvasElement | null; context: CanvasRenderingContext2D | null };
export class LeftToRightCanvases {
  create(width: number, height: number): Surface {
    const canvas = globalThis.document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context) context.direction = "ltr";
    return { canvas, context };
  }
  /** A new size clears the context's settings, the direction with them. */
  reset(surface: Surface, width: number, height: number): void {
    if (!surface.canvas) return;
    surface.canvas.width = width;
    surface.canvas.height = height;
    if (surface.context) surface.context.direction = "ltr";
  }
  /** The page's own canvas, which pdf.js asks for without an alpha channel. */
  getNoAlphaContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
    const context = canvas.getContext("2d", { alpha: false });
    if (context) context.direction = "ltr";
    return context;
  }
  destroy(surface: Surface): void {
    if (surface.canvas) surface.canvas.width = surface.canvas.height = 0;
    surface.canvas = null;
    surface.context = null;
  }
}
export type AiPdfPages = { pages: AiReadingCopy[]; totalPages: number; truncated: boolean };

/** The scale that draws a page of `width` x `height` PDF points with its long side at the AI limit (small pages are scaled up: PDF points are not pixels). */
export function pdfRenderScale(width: number, height: number): number {
  return AI_IMAGE_MAX_SIDE / Math.max(1, width, height);
}

/** The pages to read: the first `max`, and whether some were left out. */
export function pdfPagesToRead(totalPages: number, max = AI_PDF_MAX_PAGES): { count: number; truncated: boolean } {
  return { count: Math.max(0, Math.min(totalPages, max)), truncated: totalPages > max };
}

/** Reading copies of a PDF's first pages. Throws when the browser cannot render (no OffscreenCanvas) or the file is not a readable PDF; the caller then falls back to the PDF's text. */
export async function makePdfReadingCopies(file: Blob, options: { maxPages?: number } = {}): Promise<AiPdfPages> {
  if (typeof OffscreenCanvas === "undefined") throw new Error("ai_pdf_unsupported");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc ||= new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), CanvasFactory: LeftToRightCanvases });
  const document = await task.promise;
  try {
    const { count, truncated } = pdfPagesToRead(document.numPages, options.maxPages);
    const pages: AiReadingCopy[] = [];
    for (let number = 1; number <= count; number += 1) {
      const page = await document.getPage(number);
      try {
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: pdfRenderScale(base.width, base.height) });
        const canvas = new OffscreenCanvas(Math.max(1, Math.floor(viewport.width)), Math.max(1, Math.floor(viewport.height)));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("ai_pdf_unsupported");
        context.direction = "ltr";
        // A PDF page is transparent until drawn on: white, as on paper.
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context as unknown as CanvasRenderingContext2D, canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
        // The cap on bytes (and a smaller size when needed) is the reading copy's own: the page goes through it as an image.
        pages.push(await makeAiReadingCopy(await canvas.convertToBlob({ type: "image/png" })));
      } finally { page.cleanup(); }
    }
    return { pages, totalPages: document.numPages, truncated };
  } finally { await task.destroy(); }
}
