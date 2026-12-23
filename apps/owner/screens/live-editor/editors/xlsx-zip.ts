// Owns the minimal ZIP container used by the owner spreadsheet import: reads stored and deflate entries, writes stored or deflate entries, and checks CRC-32.
// Excludes spreadsheet meaning (see xlsx-reader.ts and xlsx-writer.ts). ZIP64 and encrypted archives are rejected, not decoded.

export type SpreadsheetReadCode = "legacy" | "encrypted" | "too_large" | "invalid" | "unsupported";

/** A spreadsheet that cannot be read. `en` and `ar` are plain-words messages for the owner. */
export class SpreadsheetReadError extends Error {
  constructor(readonly code: SpreadsheetReadCode, readonly en: string, readonly ar: string) {
    super(en);
    this.name = "SpreadsheetReadError";
  }
}

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;
const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const DOS_DATE_1980_01_01 = 0x21;
const FLAG_ENCRYPTED = 0x0001;
const FLAG_UTF8_NAMES = 0x0800;

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads every entry of a ZIP archive into memory, keyed by entry name. Encrypted entries are refused. */
export async function readZip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const dv = viewOf(bytes);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i -= 1) {
    if (dv.getUint32(i, true) === END_OF_CENTRAL) { end = i; break; }
  }
  if (end < 0) throw invalidArchive();
  const count = dv.getUint16(end + 10, true);
  let offset = dv.getUint32(end + 16, true);
  if (count === 0xffff || offset === 0xffffffff) throw new SpreadsheetReadError("unsupported", "This workbook is too large to read here. Split it into smaller files.", "هذا الملف كبير جدًا لقراءته هنا. قسّمه إلى ملفات أصغر.");

  const entries = new Map<string, Uint8Array>();
  let uncompressedTotal = 0;
  for (let n = 0; n < count; n += 1) {
    if (offset + 46 > bytes.length || dv.getUint32(offset, true) !== CENTRAL_HEADER) throw invalidArchive();
    const flags = dv.getUint16(offset + 8, true);
    const method = dv.getUint16(offset + 10, true);
    const compressedSize = dv.getUint32(offset + 20, true);
    const uncompressedSize = dv.getUint32(offset + 24, true);
    const nameLength = dv.getUint16(offset + 28, true);
    const extraLength = dv.getUint16(offset + 30, true);
    const commentLength = dv.getUint16(offset + 32, true);
    const localOffset = dv.getUint32(offset + 42, true);
    if (flags & FLAG_ENCRYPTED) throw new SpreadsheetReadError("encrypted", "This workbook is password-protected. Remove the password, then save it again as .xlsx or .csv.", "هذا الملف محمي بكلمة مرور. أزل كلمة المرور ثم احفظه مرة أخرى بصيغة .xlsx أو .csv.");
    uncompressedTotal += uncompressedSize;
    if (uncompressedTotal > MAX_UNCOMPRESSED_BYTES) throw new SpreadsheetReadError("too_large", "This workbook expands beyond 50 MB and cannot be read.", "يتجاوز حجم هذا الملف بعد فك الضغط 50 ميغابايت ولا يمكن قراءته.");
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    entries.set(name, await extractEntry(bytes, localOffset, method, compressedSize));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function extractEntry(bytes: Uint8Array, localOffset: number, method: number, size: number): Promise<Uint8Array> {
  const dv = viewOf(bytes);
  if (localOffset + 30 > bytes.length || dv.getUint32(localOffset, true) !== LOCAL_HEADER) throw invalidArchive();
  const start = localOffset + 30 + dv.getUint16(localOffset + 26, true) + dv.getUint16(localOffset + 28, true);
  const data = bytes.subarray(start, start + size);
  if (method === 0) return data;
  if (method === 8) return inflateRaw(data);
  throw new SpreadsheetReadError("unsupported", "This workbook uses a compression method this import cannot read. Save it as .xlsx or .csv.", "هذا الملف يستخدم طريقة ضغط لا يدعمها الاستيراد. احفظه بصيغة .xlsx أو .csv.");
}

function invalidArchive(): SpreadsheetReadError {
  return new SpreadsheetReadError("invalid", "This file is not a valid .xlsx workbook.", "هذا الملف ليس ملف .xlsx صالحًا.");
}

/** Builds a ZIP archive. Entries are stored unless `compress` is set (deflate-raw, as Excel writes them). */
export async function buildZip(files: ReadonlyArray<{ name: string; data: Uint8Array; compress?: boolean }>): Promise<Uint8Array<ArrayBuffer>> {
  const locals: Uint8Array[] = [], centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const body = file.compress ? await deflateRaw(file.data) : file.data;
    const method = file.compress ? 8 : 0;
    const crc = crc32(file.data);

    const local = new Uint8Array(30 + name.length);
    const lv = viewOf(local);
    lv.setUint32(0, LOCAL_HEADER, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, FLAG_UTF8_NAMES, true);
    lv.setUint16(8, method, true);
    lv.setUint16(12, DOS_DATE_1980_01_01, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, file.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);

    const central = new Uint8Array(46 + name.length);
    const cv = viewOf(central);
    cv.setUint32(0, CENTRAL_HEADER, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, FLAG_UTF8_NAMES, true);
    cv.setUint16(10, method, true);
    cv.setUint16(14, DOS_DATE_1980_01_01, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);

    locals.push(local, body);
    centrals.push(central);
    offset += local.length + body.length;
  }
  const centralSize = centrals.reduce((total, part) => total + part.length, 0);
  const end = new Uint8Array(22);
  const ev = viewOf(end);
  ev.setUint32(0, END_OF_CENTRAL, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + end.length);
  let position = 0;
  for (const part of [...locals, ...centrals, end]) { out.set(part, position); position += part.length; }
  return out;
}
