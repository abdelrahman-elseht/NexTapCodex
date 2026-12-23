// Owns turning a drawn profile QR into files and a printed sheet, in the browser: SVG and PNG downloads, the business logo
// as a small PNG the SVG can carry, the absolute /b/ address, safe file names and a print-only sheet. No network calls; the
// owner Share screen and the staff downloads fetch what they need and pass it in. Excludes drawing (branded-qr.ts).
import type { QrLogoImage } from "./branded-qr";

/** The address to encode: the server's canonical URL, made absolute against this origin when it is a local path. */
export function absoluteProfileUrl(url: string, origin = globalThis.location?.origin ?? ""): string {
  return url.startsWith("/") ? origin + url : url;
}

/** A plain file name from a page title or slug: letters, digits and dashes, never empty. */
export function qrFileName(name: string, extension: "svg" | "png"): string {
  const base = name.normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).toLowerCase();
  return `${base || "nextap"}-qr.${extension}`;
}

export function svgBlob(svg: string): Blob {
  return new Blob([svg], { type: "image/svg+xml" });
}

/** The SVG drawn on a white square canvas at `size` pixels, as a PNG. */
export async function svgToPng(svg: string, size = 1024): Promise<Blob> {
  const url = URL.createObjectURL(svgBlob(svg));
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas_unavailable");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.drawImage(image, 0, 0, size, size);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("png_failed"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A brand logo file shrunk to at most `max` pixels on its long side, as a PNG data URL the SVG can carry inside it. */
export async function logoForQr(file: Blob, max = 256): Promise<QrLogoImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas_unavailable");
    context.drawImage(bitmap, 0, 0, width, height);
    return { href: canvas.toDataURL("image/png"), width, height };
  } finally {
    bitmap.close();
  }
}

/** Saves a file through a temporary link; the browser shows its own download UI. */
export function downloadFile(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Prints one sheet with the QR, the page name and its address, and nothing else of the app. */
export function printQrSheet(svg: string, title: string, address: string, dir: "ltr" | "rtl" = "ltr"): void {
  const sheet = document.createElement("div");
  sheet.id = "nextap-qr-print";
  sheet.dir = dir;
  const style = document.createElement("style");
  style.textContent = `@media screen{#nextap-qr-print{display:none}}
@media print{@page{margin:16mm}body>*:not(#nextap-qr-print){display:none!important}
#nextap-qr-print{display:flex;flex-direction:column;align-items:center;gap:6mm;font:16px system-ui,sans-serif;color:#111;text-align:center}
#nextap-qr-print img{width:120mm;height:120mm}#nextap-qr-print h1{font-size:22px;margin:0}#nextap-qr-print p{margin:0;word-break:break-all}}`;
  const heading = document.createElement("h1");
  heading.textContent = title;
  const image = document.createElement("img");
  image.alt = "";
  const url = URL.createObjectURL(svgBlob(svg));
  image.src = url;
  const line = document.createElement("p");
  line.textContent = address;
  for (const child of [style, heading, image, line]) sheet.appendChild(child);
  document.body.appendChild(sheet);
  const done = () => {
    sheet.remove();
    URL.revokeObjectURL(url);
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  // The image is a local blob; wait for it so the printed page is never blank.
  image.decode().catch(() => undefined).then(() => window.print());
  setTimeout(done, 60_000);
}
