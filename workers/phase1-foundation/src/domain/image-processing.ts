import { DomainError } from "./errors.js";

export interface ImageValidationLimits {
  maxUploadBytes?: number;
  maxWidth?: number;
  maxHeight?: number;
  maxPixels?: number;
}

interface CompressedImageInput {
  bytes: Uint8Array;
  declaredContentType: string;
}

export interface VerifiedImage {
  bytes: Uint8Array;
  contentType: "image/avif" | "image/webp" | "image/jpeg";
  byteLength: number;
  width: number;
  height: number;
  sha256: string;
}

interface Box {
  type: string;
  start: number;
  end: number;
}

interface Dimensions {
  width: number;
  height: number;
}

function malformed(): never {
  throw new DomainError("invalid_avif_image", 415);
}

function malformedWebp(): never { throw new DomainError("invalid_webp_image", 415); }

function inspectWebp(bytes: Uint8Array): Dimensions {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (offset: number) => {
    if (offset + 4 > view.byteLength) return malformedWebp();
    return view.getUint32(offset, true);
  };
  const u8 = (offset: number) => {
    if (offset < 0 || offset >= bytes.byteLength) return malformedWebp();
    const value = bytes[offset];
    return value === undefined ? malformedWebp() : value;
  };
  if (bytes.byteLength < 20 || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF" ||
    String.fromCharCode(...bytes.subarray(8, 12)) !== "WEBP" || u32(4) !== bytes.byteLength - 8) return malformedWebp();
  let offset = 12;
  let dimensions: Dimensions | undefined;
  let hasVp8x = false;
  let hasImagePayload = false;
  while (offset < bytes.byteLength) {
    if (offset + 8 > bytes.byteLength) return malformedWebp();
    const type = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const size = u32(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > bytes.byteLength || end + (size & 1) > bytes.byteLength) return malformedWebp();
    if (type === "ANIM" || type === "ANMF") return malformedWebp();
    if (type === "VP8X") {
      if (hasVp8x || size !== 10 || (u8(start) & 0x02) !== 0 || (u8(start) & 0xc1) !== 0) return malformedWebp();
      hasVp8x = true;
      dimensions = { width: 1 + u8(start + 4) + (u8(start + 5) << 8) + (u8(start + 6) << 16),
        height: 1 + u8(start + 7) + (u8(start + 8) << 8) + (u8(start + 9) << 16) };
    } else if (type === "VP8 ") {
      if (dimensions && !hasVp8x || size < 10 || u8(start + 3) !== 0x9d || u8(start + 4) !== 0x01 || u8(start + 5) !== 0x2a) return malformedWebp();
      const frame = { width: (u8(start + 6) | u8(start + 7) << 8) & 0x3fff, height: (u8(start + 8) | u8(start + 9) << 8) & 0x3fff };
      if (!frame.width || !frame.height || (dimensions && (dimensions.width !== frame.width || dimensions.height !== frame.height))) return malformedWebp();
      dimensions = frame;
      hasImagePayload = true;
    } else if (type === "VP8L") {
      if (dimensions && !hasVp8x || size < 5 || u8(start) !== 0x2f) return malformedWebp();
      const width = 1 + u8(start + 1) + ((u8(start + 2) & 0x3f) << 8);
      const height = 1 + (u8(start + 2) >> 6) + (u8(start + 3) << 2) + ((u8(start + 4) & 0x0f) << 10);
      if (dimensions && (dimensions.width !== width || dimensions.height !== height)) return malformedWebp();
      dimensions = { width, height };
      hasImagePayload = true;
    }
    offset = end + (size & 1);
  }
  if (!dimensions || !dimensions.width || !dimensions.height || !hasImagePayload) return malformedWebp();
  return dimensions;
}

class Reader {
  constructor(readonly view: DataView, public offset = 0, readonly end = view.byteLength) {}

  number(length: number): number {
    if (this.offset + length > this.end) return malformed();
    let value = 0;
    for (let index = 0; index < length; index += 1) {
      value = value * 256 + this.view.getUint8(this.offset);
      this.offset += 1;
    }
    if (!Number.isSafeInteger(value)) return malformed();
    return value;
  }

  type(): string {
    return String.fromCharCode(this.number(1), this.number(1), this.number(1), this.number(1));
  }

  skip(length: number): void {
    if (this.offset + length > this.end) return malformed();
    this.offset += length;
  }

  fullBox(): { version: number; flags: number } {
    return { version: this.number(1), flags: this.number(3) };
  }

  box(): Box {
    const offset = this.offset;
    const size = this.number(4);
    const type = this.type();
    const end = size === 0 ? this.end : offset + (size === 1 ? this.number(8) : size);
    if (end < this.offset || end > this.end) return malformed();
    const start = this.offset;
    this.offset = end;
    return { type, start, end };
  }
}

function inBox(view: DataView, box: Box): Reader {
  return new Reader(view, box.start, box.end);
}

function collect(reader: Reader, ...types: string[]): Map<string, Box> {
  const result = new Map<string, Box>();
  while (reader.offset < reader.end) {
    const box = reader.box();
    if (!types.includes(box.type)) continue;
    if (result.has(box.type)) return malformed();
    result.set(box.type, box);
  }
  return result;
}

function required(collection: Map<string, Box>, type: string): Box {
  return collection.get(type) ?? malformed();
}

function checkBrand(reader: Reader): void {
  const majorBrand = reader.type();
  if (majorBrand === "avis") return malformed();
  reader.skip(4);
  let isAvif = majorBrand === "avif";
  while (reader.offset < reader.end) {
    if (reader.type() === "avif") isAvif = true;
  }
  if (!isAvif) malformed();
}

function primaryItem(reader: Reader): number {
  const { version } = reader.fullBox();
  if (version > 1) return malformed();
  const id = reader.number(version === 0 ? 2 : 4);
  if (id === 0 || reader.offset !== reader.end) return malformed();
  return id;
}

function checkItemType(reader: Reader, primaryId: number): void {
  const { version } = reader.fullBox();
  if (version > 1) return malformed();
  const count = reader.number(version === 0 ? 2 : 4);
  let found = false;
  for (let index = 0; index < count; index += 1) {
    const box = reader.box();
    const entry = inBox(reader.view, box);
    const { version: entryVersion } = entry.fullBox();
    if (box.type !== "infe" || (entryVersion !== 2 && entryVersion !== 3)) return malformed();
    const id = entry.number(entryVersion === 2 ? 2 : 4);
    const protectionIndex = entry.number(2);
    const type = entry.type();
    if (protectionIndex !== 0 || !["av01", "Exif", "mime", "uri "].includes(type)) return malformed();
    let hasNameTerminator = false;
    while (entry.offset < entry.end) {
      if (entry.number(1) === 0) {
        hasNameTerminator = true;
        break;
      }
    }
    if (!hasNameTerminator) return malformed();
    if (id !== primaryId) continue;
    if (found || type !== "av01") return malformed();
    found = true;
  }
  if (!found || reader.offset !== reader.end) malformed();
}

function propertyIndices(reader: Reader, primaryId: number): Set<number> {
  const { version, flags } = reader.fullBox();
  if (version > 1 || flags > 1) return malformed();
  const wide = flags === 1;
  const indices = new Set<number>();
  const count = reader.number(4);
  let found = false;
  for (let entry = 0; entry < count; entry += 1) {
    const id = reader.number(version === 0 ? 2 : 4);
    const properties = reader.number(1);
    if (id !== primaryId) {
      reader.skip(properties * (wide ? 2 : 1));
      continue;
    }
    if (found) return malformed();
    found = true;
    for (let property = 0; property < properties; property += 1) {
      const index = reader.number(wide ? 2 : 1) & (wide ? 0x7fff : 0x7f);
      if (index > 0) indices.add(index);
    }
  }
  if (reader.offset !== reader.end) return malformed();
  return indices;
}

function imageDimensions(reader: Reader, primaryId: number): Dimensions {
  const boxes = collect(reader, "ipco", "ipma");
  const indices = propertyIndices(inBox(reader.view, required(boxes, "ipma")), primaryId);
  const properties = inBox(reader.view, required(boxes, "ipco"));
  let dimensions: Dimensions | undefined;
  let hasCodecConfiguration = false;
  for (let index = 1; properties.offset < properties.end; index += 1) {
    const box = properties.box();
    if (!indices.delete(index)) continue;
    const property = inBox(reader.view, box);
    if (box.type === "ispe") {
      if (dimensions || property.number(4) !== 0) return malformed();
      const width = property.number(4);
      const height = property.number(4);
      if (width === 0 || height === 0 || property.offset !== property.end) return malformed();
      dimensions = { width, height };
    }
    if (box.type === "av1C") {
      if (hasCodecConfiguration || property.number(1) !== 0x81 || property.end - property.offset < 3) {
        return malformed();
      }
      hasCodecConfiguration = true;
    }
  }
  if (!dimensions || !hasCodecConfiguration || indices.size > 0) return malformed();
  return dimensions;
}

function sequenceDimensions(reader: Reader): Dimensions {
  let bitsLeft = 0;
  let byte = 0;
  function readBits(width: number): number {
    let value = 0;
    for (let index = 0; index < width; index += 1) {
      if (bitsLeft === 0) {
        byte = reader.number(1);
        bitsLeft = 8;
      }
      bitsLeft -= 1;
      value = value * 2 + ((byte >> bitsLeft) & 1);
    }
    return value;
  }
  readBits(3); // seq_profile
  // libavif emits the reduced header for a single still image.
  if (readBits(2) !== 3) return malformed();
  readBits(5); // seq_level_idx
  const widthBits = readBits(4) + 1;
  const heightBits = readBits(4) + 1;
  return { width: readBits(widthBits) + 1, height: readBits(heightBits) + 1 };
}

function obuLength(reader: Reader): number {
  let length = 0;
  for (let index = 0; index < 8; index += 1) {
    const byte = reader.number(1);
    length += (byte & 0x7f) * 128 ** index;
    if ((byte & 0x80) === 0 && Number.isSafeInteger(length)) return length;
  }
  return malformed();
}

function checkAv1Stream(reader: Reader, dimensions: Dimensions): void {
  let sequence = false;
  let frame = false;
  while (reader.offset < reader.end) {
    const header = reader.number(1);
    const type = (header >> 3) & 0xf;
    if ((header & 0x83) !== 0x02 || type === 0) return malformed();
    if ((header & 4) !== 0 && (reader.number(1) & 7) !== 0) return malformed();
    const length = obuLength(reader);
    const payloadStart = reader.offset;
    reader.skip(length);
    if (type === 1) {
      if (sequence || length === 0) return malformed();
      const coded = sequenceDimensions(new Reader(reader.view, payloadStart, reader.offset));
      if (coded.width !== dimensions.width || coded.height !== dimensions.height) return malformed();
      sequence = true;
    }
    if ((type === 3 || type === 6) && length > 0 && sequence) frame = true;
  }
  if (!sequence || !frame) malformed();
}

function checkPrimaryPayload(reader: Reader, primaryId: number, mdat: Box, dimensions: Dimensions): void {
  const { version } = reader.fullBox();
  if (version > 2) return malformed();
  const fields = reader.number(2);
  const offsetSize = fields >> 12;
  const lengthSize = (fields >> 8) & 15;
  const baseSize = (fields >> 4) & 15;
  const indexSize = version === 0 ? 0 : fields & 15;
  if ([offsetSize, lengthSize, baseSize, indexSize].some((size) => size !== 0 && size !== 4 && size !== 8)) {
    return malformed();
  }
  const count = reader.number(version === 2 ? 4 : 2);
  let found = false;
  for (let index = 0; index < count; index += 1) {
    const id = reader.number(version === 2 ? 4 : 2);
    const construction = reader.number(version === 0 ? 0 : 2);
    const dataReference = reader.number(2);
    const baseOffset = reader.number(baseSize);
    const extents = reader.number(2);
    if (id !== primaryId) {
      reader.skip(extents * (indexSize + offsetSize + lengthSize));
      continue;
    }
    // The browser compressor writes one contiguous AV1 primary item into mdat.
    if (found || construction !== 0 || dataReference !== 0 || extents !== 1) return malformed();
    found = true;
    reader.skip(indexSize);
    const start = baseOffset + reader.number(offsetSize);
    const length = reader.number(lengthSize);
    const end = start + length;
    if (length === 0 || start < mdat.start || end > mdat.end) return malformed();
    checkAv1Stream(new Reader(reader.view, start, end), dimensions);
  }
  if (!found || reader.offset !== reader.end) malformed();
}

function inspectAvif(bytes: Uint8Array): Dimensions {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reader = new Reader(view);
  const brand = reader.box();
  if (brand.type !== "ftyp") return malformed();
  checkBrand(inBox(view, brand));
  const boxes = new Map<string, Box>();
  while (reader.offset < reader.end) {
    const box = reader.box();
    if (box.type === "moov") return malformed();
    if (["meta", "mdat"].includes(box.type)) {
      if (boxes.has(box.type)) return malformed();
      boxes.set(box.type, box);
    }
  }
  const meta = inBox(view, required(boxes, "meta"));
  if (meta.number(4) !== 0) return malformed();
  const contents = collect(meta, "hdlr", "pitm", "iinf", "iprp", "iloc");
  const handler = inBox(view, required(contents, "hdlr"));
  handler.skip(8);
  if (handler.type() !== "pict") return malformed();
  const primaryId = primaryItem(inBox(view, required(contents, "pitm")));
  checkItemType(inBox(view, required(contents, "iinf")), primaryId);
  const dimensions = imageDimensions(inBox(view, required(contents, "iprp")), primaryId);
  checkPrimaryPayload(inBox(view, required(contents, "iloc")), primaryId, required(boxes, "mdat"), dimensions);
  return dimensions;
}

/** Validates the browser compressor's still AVIF container and primary AV1 stream framing. */
export async function validateCompressedImage(
  input: CompressedImageInput,
  limits: ImageValidationLimits = {},
): Promise<VerifiedImage> {
  const { maxUploadBytes, maxWidth, maxHeight, maxPixels } = limits;
  for (const limit of [maxUploadBytes, maxWidth, maxHeight, maxPixels]) {
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
      throw new DomainError("invalid_image_validation_limits", 500);
    }
  }

  const { bytes, declaredContentType } = input;
  if (declaredContentType === "image/svg+xml" || declaredContentType === "image/svg") {
    throw new DomainError("unsupported_image_type", 415);
  }
  if (declaredContentType !== "image/avif" && declaredContentType !== "image/webp") {
    throw new DomainError("unsupported_or_mismatched_media_type", 415);
  }
  if (bytes.byteLength === 0 || (maxUploadBytes !== undefined && bytes.byteLength > maxUploadBytes)) {
    throw new DomainError("invalid_media_size", 413);
  }
  const isWebp = declaredContentType === "image/webp";
  if (isWebp !== (bytes.byteLength >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP")) {
    throw new DomainError("unsupported_or_mismatched_media_type", 415);
  }
  const { width, height } = isWebp ? inspectWebp(bytes) : inspectAvif(bytes);
  if ((maxWidth !== undefined && width > maxWidth) || (maxHeight !== undefined && height > maxHeight) ||
      (maxPixels !== undefined && width > Math.floor(maxPixels / height))) {
    throw new DomainError("image_dimensions_exceed_policy", 413);
  }
  const hashInput = bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest("SHA-256", hashInput);
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { bytes, contentType: declaredContentType, byteLength: bytes.byteLength, width, height, sha256 };
}

function malformedJpeg(): never { throw new DomainError("invalid_jpeg_image", 415); }

/** The frame size of a JPEG: start and end markers, then the marker segments up to the first frame header (SOFn). */
function inspectJpeg(bytes: Uint8Array): Dimensions {
  const at = (offset: number) => {
    const value = bytes[offset];
    return value === undefined ? malformedJpeg() : value;
  };
  if (bytes.byteLength < 8 || at(0) !== 0xff || at(1) !== 0xd8 || at(bytes.byteLength - 2) !== 0xff || at(bytes.byteLength - 1) !== 0xd9) return malformedJpeg();
  let offset = 2;
  while (offset < bytes.byteLength - 2) {
    if (at(offset) !== 0xff) return malformedJpeg();
    while (at(offset) === 0xff) offset += 1;
    const marker = at(offset);
    offset += 1;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    // Start of scan or end of image before any frame header: no size to read.
    if (marker === 0xda || marker === 0xd9) return malformedJpeg();
    const length = (at(offset) << 8) | at(offset + 1);
    if (length < 2 || offset + length > bytes.byteLength) return malformedJpeg();
    const frame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (frame) {
      if (length < 8) return malformedJpeg();
      const height = (at(offset + 3) << 8) | at(offset + 4);
      const width = (at(offset + 5) << 8) | at(offset + 6);
      if (!width || !height) return malformedJpeg();
      return { width, height };
    }
    offset += length;
  }
  return malformedJpeg();
}

/** Validates the JPEG share copy of a cover or logo (media_asset_share_images): declared type, byte cap, JPEG framing and its
 * real size, then hashes it. Only for that file: every other owner photo is AVIF or WebP (validateCompressedImage). */
export async function validateShareJpeg(input: CompressedImageInput, maxUploadBytes: number): Promise<VerifiedImage> {
  const { bytes, declaredContentType } = input;
  if (declaredContentType !== "image/jpeg") throw new DomainError("unsupported_or_mismatched_media_type", 415);
  if (bytes.byteLength === 0 || bytes.byteLength > maxUploadBytes) throw new DomainError("invalid_media_size", 413);
  const { width, height } = inspectJpeg(bytes);
  const hashInput = bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest("SHA-256", hashInput);
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { bytes, contentType: "image/jpeg", byteLength: bytes.byteLength, width, height, sha256 };
}
