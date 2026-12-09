// Owns the bounded native WebP fallback off the UI thread; AVIF encoding remains in the shared worker path.

const SCALES = [1, 0.72, 0.5] as const;
const QUALITIES = [0.72, 0.5, 0.32] as const;

self.onmessage = async (event: MessageEvent<{ file: File; maxBytes: number; maxPixels: number }>) => {
  const { file, maxBytes, maxPixels } = event.data;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > maxPixels) {
      self.postMessage({ blob: null });
      return;
    }
    const canvas = new OffscreenCanvas(1, 1);
    for (const scale of SCALES) {
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) break;
      context.drawImage(bitmap, 0, 0, width, height);
      for (const quality of QUALITIES) {
        const blob = await canvas.convertToBlob({ type: "image/webp", quality });
        if (blob.type === "image/webp" && blob.size <= maxBytes) {
          self.postMessage({ blob });
          return;
        }
      }
    }
    self.postMessage({ blob: null });
  } catch {
    self.postMessage({ blob: null });
  } finally {
    bitmap?.close();
  }
};
