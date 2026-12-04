import encode from "@jsquash/avif/encode.js";
import type { CompressionResponse } from "./compress-for-upload.js";

// Compression effort and size targets carried over from the owner's Compression tool.
const MAX_INITIAL_EDGE = 800;
const MAX_TARGET_BYTES = 16_000;
const MIN_TARGET_BYTES = 1_024;
const START_QUALITY = 50;
const MIN_QUALITY = 25;
const MAX_RESIZE_PASSES = 8;
const MIN_RESIZE_EDGE = 64;

type EncodedImage = Omit<Extract<CompressionResponse, { type: "complete" }>, "type">;

const compressionWorker = self as DedicatedWorkerGlobalScope;

compressionWorker.onmessage = async (event: MessageEvent<File>) => {
  try {
    const compressed = await compressFile(event.data);
    const response: CompressionResponse = { type: "complete", ...compressed };
    compressionWorker.postMessage(response, [compressed.buffer]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Image compression failed. Try a different image.";
    const response: CompressionResponse = { type: "error", message };
    compressionWorker.postMessage(response);
  }
};

async function compressFile(file: File): Promise<EncodedImage> {
  const bitmap = await decodeFile(file);
  const pixels = readBitmap(bitmap);
  const targetBytes = Math.min(MAX_TARGET_BYTES, Math.max(MIN_TARGET_BYTES, Math.round(file.size * 0.88)));
  try {
    return await encodeBestFit(pixels, targetBytes);
  } catch (error) {
    throw new Error("Image compression failed. Reload the page or try a different image.", { cause: error });
  }
}

async function decodeFile(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (error) {
    throw new Error("This browser could not open the image. Try another image file or export it as PNG or JPEG.", { cause: error });
  }
}

function readBitmap(bitmap: ImageBitmap): ImageData {
  try {
    const scale = Math.min(1, MAX_INITIAL_EDGE / Math.max(bitmap.width, bitmap.height));
    return drawPixels(bitmap, scale);
  } finally {
    bitmap.close();
  }
}

async function encodeBestFit(pixels: ImageData, targetBytes: number): Promise<EncodedImage> {
  const initial = await encodeAtQuality(pixels, START_QUALITY);
  if (initial.buffer.byteLength <= targetBytes) return initial;

  const minimum = await encodeAtQuality(pixels, MIN_QUALITY);
  if (minimum.buffer.byteLength <= targetBytes) {
    return searchQuality(pixels, targetBytes, minimum, START_QUALITY - 1);
  }
  return resizeToFit(pixels, targetBytes, minimum);
}

async function resizeToFit(pixels: ImageData, targetBytes: number, minimum: EncodedImage): Promise<EncodedImage> {
  for (let pass = 0; pass < MAX_RESIZE_PASSES && Math.max(pixels.width, pixels.height) > MIN_RESIZE_EDGE; pass += 1) {
    const scale = Math.sqrt(targetBytes / minimum.buffer.byteLength) * 0.98;
    const resized = resizePixels(pixels, scale);
    if (resized.width === pixels.width && resized.height === pixels.height) break;
    pixels = resized;
    minimum = await encodeAtQuality(pixels, MIN_QUALITY);
    if (minimum.buffer.byteLength <= targetBytes) return searchQuality(pixels, targetBytes, minimum, START_QUALITY);
  }
  return minimum;
}

async function searchQuality(
  pixels: ImageData, targetBytes: number, bestFit: EncodedImage, highestQuality: number,
): Promise<EncodedImage> {
  let lowestQuality = bestFit.quality + 1;
  while (lowestQuality <= highestQuality) {
    const quality = Math.ceil((lowestQuality + highestQuality) / 2);
    const candidate = await encodeAtQuality(pixels, quality);
    if (candidate.buffer.byteLength <= targetBytes) {
      bestFit = candidate;
      lowestQuality = quality + 1;
    } else {
      highestQuality = quality - 1;
    }
  }
  return bestFit;
}

async function encodeAtQuality(pixels: ImageData, quality: number): Promise<EncodedImage> {
  const buffer = await encode(pixels, {
    quality, speed: 10, qualityAlpha: -1, bitDepth: 8, subsample: 2, enableSharpYUV: true,
  });
  return { buffer, width: pixels.width, height: pixels.height, quality };
}

function resizePixels(pixels: ImageData, scale: number): ImageData {
  const sourceCanvas = new OffscreenCanvas(pixels.width, pixels.height);
  canvasContext(sourceCanvas).putImageData(pixels, 0, 0);
  return drawPixels(sourceCanvas, scale);
}

function drawPixels(source: ImageBitmap | OffscreenCanvas, scale: number): ImageData {
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const context = canvasContext(new OffscreenCanvas(width, height));
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

function canvasContext(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Image processing is unavailable in this browser. Try reloading or using a different browser.");
  return context;
}
