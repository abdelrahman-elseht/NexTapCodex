// Makes the reading copies of one screenshot the way the owner's browser does (browser-media/ai-reading-copy.ts): the long side cut to 1568 pixels, JPEG at falling
// quality until it is at most 600,000 bytes. PREP=whole sends the screenshot as one copy.
const MAX_SIDE = 1568, MAX_BYTES = 600_000, QUALITIES = [85, 75, 65, 50, 40, 30];

async function jpeg(sharp, source, region) {
  const base = sharp(source).flatten({ background: "#fff" });
  const { width, height } = region ?? await sharp(source).metadata();
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  for (const quality of QUALITIES) {
    const out = await (region ? base.clone().extract({ left: region.x, top: region.y, width, height }) : base.clone()).resize(Math.round(width * scale), Math.round(height * scale)).jpeg({ quality }).toBuffer();
    if (out.length <= MAX_BYTES) return out;
  }
  throw new Error("reading copy too large");
}

export async function prepare(sharp, source, mode) {
  if (mode === "whole") return [await jpeg(sharp, source)];
  throw new Error(`PREP=${mode} is not known`);
}
