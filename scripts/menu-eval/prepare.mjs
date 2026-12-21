// Makes the reading copies of one screenshot the way the owner's browser does (browser-media/ai-reading-copy.ts makeMenuCopies): the guard copy for d1 (long side at most 1568 px, JPEG at falling
// quality until at most 600,000 bytes) and, when the screenshot is bigger than that, the read copy for the vision model (at most 3,000,000 pixels, JPEG at most 800,000 bytes, no long-side cap).
// PREP=whole (default) sends both; PREP=small sends the guard copy only (the behaviour before the read copy: GLM then reads the 1568 px copy).
const GUARD = { maxSide: 1568, maxPixels: Infinity, maxBytes: 600_000 }, READ = { maxSide: Infinity, maxPixels: 3_000_000, maxBytes: 800_000 }, QUALITIES = [85, 75, 65, 50, 40, 30];

async function jpeg(sharp, source, limits) {
  const base = sharp(source).flatten({ background: "#fff" });
  const { width, height } = await sharp(source).metadata();
  const scale = Math.min(1, limits.maxSide / Math.max(width, height), Math.sqrt(limits.maxPixels / (width * height)));
  const size = { width: Math.round(width * scale), height: Math.round(height * scale) };
  for (const quality of QUALITIES) {
    const buffer = await base.clone().resize(size.width, size.height).jpeg({ quality }).toBuffer();
    if (buffer.length <= limits.maxBytes) return { buffer, ...size };
  }
  throw new Error("reading copy too large");
}

/** { guard, read } with read null when it would not be bigger than guard. */
export async function prepare(sharp, source, mode) {
  if (mode !== "whole" && mode !== "small") throw new Error(`PREP=${mode} is not known`);
  const guard = await jpeg(sharp, source, GUARD);
  if (mode === "small") return { guard, read: null };
  const read = await jpeg(sharp, source, READ);
  return { guard, read: read.width * read.height > guard.width * guard.height ? read : null };
}
