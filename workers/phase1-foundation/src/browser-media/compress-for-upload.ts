type CompressedImage = {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  quality: number;
  format: "image/avif";
};

export type CompressionResponse =
  | { type: "complete"; buffer: ArrayBuffer; width: number; height: number; quality: number }
  | { type: "error"; message: string };

export async function compressForUpload(file: File): Promise<CompressedImage> {
  const worker = new Worker(new URL("./automatic-compression-worker.js", import.meta.url), { type: "module" });
  try {
    const { buffer, width, height, quality } = await encodeInWorker(worker, file);
    const format = "image/avif";
    return {
      blob: new Blob([buffer], { type: format }),
      fileName: `${file.name.replace(/(?<=.)\.[^.]+$/, "")}.avif`,
      width,
      height,
      quality,
      format,
    };
  } finally {
    worker.terminate();
  }
}

function encodeInWorker(worker: Worker, file: File): Promise<Extract<CompressionResponse, { type: "complete" }>> {
  return new Promise((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<CompressionResponse>) => {
      const response = event.data;
      if (response?.type === "error") {
        reject(new Error(response.message));
      } else if (response?.type === "complete" && response.buffer instanceof ArrayBuffer && response.buffer.byteLength > 0) {
        resolve(response);
      } else {
        reject(new Error("Image compression returned an invalid response. Try again."));
      }
    };
    worker.onerror = (event) => {
      reject(new Error("Image compression could not run. Reload the page and try again.", { cause: event.message }));
    };
    worker.onmessageerror = () => reject(new Error("The compressed image could not be read. Try again."));
    worker.postMessage(file);
  });
}
