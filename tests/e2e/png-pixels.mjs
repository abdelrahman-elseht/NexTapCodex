// Owns reading Playwright PNG screenshots as pixels for the site-templates specs and the base-versus-branch compare script.
// Excludes screenshot capture and any browser logic. Handles only 8-bit RGB and RGBA, non-interlaced PNGs (what Chromium writes).
import { Buffer } from "node:buffer";
import { inflateSync } from "node:zlib";

/** @typedef {{ width: number, height: number, data: Uint8Array }} Raster  RGBA, 4 bytes per pixel */

/** @param {Uint8Array} buffer @returns {Raster} */
export function decodePng(buffer) {
  const view = Buffer.from(buffer);
  if (view.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG file");
  let offset = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  /** @type {Buffer[]} */
  const idat = [];
  while (offset < view.length) {
    const length = view.readUInt32BE(offset);
    const type = view.toString("ascii", offset + 4, offset + 8);
    const body = view.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") { width = body.readUInt32BE(0); height = body.readUInt32BE(4); bitDepth = body[8] ?? 0; colorType = body[9] ?? 0; interlace = body[12] ?? 0; }
    else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) throw new Error(`unsupported PNG (depth ${bitDepth}, colour type ${colorType}, interlace ${interlace})`);
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 0;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[y * (stride + 1) + 1 + x] ?? 0;
      const left = x >= channels ? (rows[y * stride + x - channels] ?? 0) : 0;
      const up = y > 0 ? (rows[(y - 1) * stride + x] ?? 0) : 0;
      const upLeft = y > 0 && x >= channels ? (rows[(y - 1) * stride + x - channels] ?? 0) : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const estimate = left + up - upLeft;
        const dLeft = Math.abs(estimate - left), dUp = Math.abs(estimate - up), dUpLeft = Math.abs(estimate - upLeft);
        predicted = dLeft <= dUp && dLeft <= dUpLeft ? left : dUp <= dUpLeft ? up : upLeft;
      }
      rows[y * stride + x] = (value + predicted) & 0xff;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = rows[i * channels] ?? 0;
    data[i * 4 + 1] = rows[i * channels + 1] ?? 0;
    data[i * 4 + 2] = rows[i * channels + 2] ?? 0;
    data[i * 4 + 3] = channels === 4 ? (rows[i * channels + 3] ?? 255) : 255;
  }
  return { width, height, data };
}

/** Counts near-white pixels (all of R, G, B at or above `floor`) inside a column range of a raster. @param {Raster} raster */
export function nearWhiteInColumns(raster, fromColumn, toColumn, floor = 250) {
  let white = 0;
  for (let y = 0; y < raster.height; y += 1) {
    for (let x = Math.max(0, fromColumn); x < Math.min(raster.width, toColumn); x += 1) {
      const i = (y * raster.width + x) * 4;
      if ((raster.data[i] ?? 0) >= floor && (raster.data[i + 1] ?? 0) >= floor && (raster.data[i + 2] ?? 0) >= floor) white += 1;
    }
  }
  return white;
}

/**
 * Pixel-exact comparison of two rasters. Differing sizes count as fully different (`sameSize: false`).
 * @param {Raster} a @param {Raster} b
 */
export function diffRasters(a, b) {
  if (a.width !== b.width || a.height !== b.height) return { sameSize: false, differing: a.width * a.height, total: a.width * a.height, percent: 100, bbox: null };
  let differing = 0, minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let i = 0; i < a.width * a.height; i += 1) {
    if (a.data[i * 4] !== b.data[i * 4] || a.data[i * 4 + 1] !== b.data[i * 4 + 1] || a.data[i * 4 + 2] !== b.data[i * 4 + 2]) {
      differing += 1;
      const x = i % a.width, y = Math.floor(i / a.width);
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
  }
  const total = a.width * a.height;
  return { sameSize: true, differing, total, percent: Number(((differing / total) * 100).toFixed(4)), bbox: differing ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } : null };
}
