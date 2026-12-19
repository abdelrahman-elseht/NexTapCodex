// Writes a template heading font's line metrics into the woff2 file itself (hhea, OS/2 typo and win values), so
// browsers that ignore @font-face ascent-override/descent-override (Safari) place the letters where the overrides do.
// Only those untransformed tables change; glyphs are untouched. Usage: node woff2-metrics.mjs jobs.json
// jobs.json: [{ "in": "path.woff2", "out": "path.woff2", "asc": 110.8, "desc": 36.9 }]  (percent of the em, as in CSS)
import { readFileSync, writeFileSync } from "node:fs";
import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

const TAGS = ["cmap","head","hhea","hmtx","maxp","name","OS/2","post","cvt ","fpgm","glyf","loca","prep","CFF ","VORG","EBDT","EBLC","gasp","hdmx","kern","LTSH","PCLT","VDMX","vhea","vmtx","BASE","GDEF","GPOS","GSUB","EBSC","JSTF","MATH","CBDT","CBLC","COLR","CPAL","SVG ","sbix","acnt","avar","bdat","bloc","bsln","cvar","fdsc","feat","fmtx","fvar","gvar","hsty","just","lcar","mort","morx","opbd","prop","trak","Zapf","Silf","Glat","Gloc","Feat","Sill"];

function base128(buf, pos) {
  let v = 0;
  for (let i = 0; i < 5; i++) { const b = buf[pos.i++]; v = v * 128 + (b & 127); if (!(b & 128)) return v; }
  throw new Error("bad UIntBase128");
}

function patch(job) {
  const buf = readFileSync(job.in);
  if (buf.toString("latin1", 0, 4) !== "wOF2") throw new Error(`${job.in}: not woff2`);
  const numTables = buf.readUInt16BE(12), compressed = buf.readUInt32BE(20);
  const pos = { i: 48 }, tables = [];
  for (let n = 0; n < numTables; n++) {
    const flags = buf[pos.i++]; let tag = TAGS[flags & 63];
    if ((flags & 63) === 63) { tag = buf.toString("latin1", pos.i, pos.i + 4); pos.i += 4; }
    const version = flags >> 6, orig = base128(buf, pos);
    const transformed = (tag === "glyf" || tag === "loca") ? version === 0 : version !== 0;
    const len = transformed ? base128(buf, pos) : orig;
    tables.push({ tag, len });
  }
  const start = pos.i, data = Buffer.from(brotliDecompressSync(buf.subarray(start, start + compressed)));
  let off = 0; const at = {};
  for (const t of tables) { at[t.tag] = off; off += t.len; }
  const head = at.head, hhea = at.hhea, os2 = at["OS/2"];
  if (head === undefined || hhea === undefined) throw new Error(`${job.in}: no head/hhea`);
  const upm = data.readUInt16BE(head + 18);
  const asc = Math.round(job.asc / 100 * upm), desc = Math.round(job.desc / 100 * upm);
  data.writeInt16BE(asc, hhea + 4); data.writeInt16BE(-desc, hhea + 6); data.writeInt16BE(0, hhea + 8);
  if (os2 !== undefined) {
    data.writeInt16BE(asc, os2 + 68); data.writeInt16BE(-desc, os2 + 70); data.writeInt16BE(0, os2 + 72);
    data.writeUInt16BE(asc, os2 + 74); data.writeUInt16BE(desc, os2 + 76);
    data.writeUInt16BE(data.readUInt16BE(os2 + 62) | 0x80, os2 + 62); // USE_TYPO_METRICS
  }
  const packed = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT } });
  const pad = (4 - ((start + packed.length) % 4)) % 4;
  const out = Buffer.concat([buf.subarray(0, start), packed, Buffer.alloc(pad)]);
  out.writeUInt32BE(out.length, 8); out.writeUInt32BE(packed.length, 20);
  out.writeUInt32BE(0, 28); out.writeUInt32BE(0, 32); out.writeUInt32BE(0, 36); out.writeUInt32BE(0, 40); out.writeUInt32BE(0, 44); // no metadata/private block
  writeFileSync(job.out, out);
  return { file: job.out, upm, asc, desc, bytes: out.length };
}

for (const job of JSON.parse(readFileSync(process.argv[2], "utf8"))) console.log(JSON.stringify(patch(job)));
