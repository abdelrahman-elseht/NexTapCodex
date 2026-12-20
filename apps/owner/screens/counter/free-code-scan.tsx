// Owns the cashier's camera scan of a guest's free-item code (the QR on the guest's /b/<slug>/free page, or the one-time
// reward QR on the guest's sent order, Dec 20): the rear camera in a video element and the token read from the code
// (guest-card-share.ts freeCodeToken). Codes are read by the browser's BarcodeDetector, or where it is missing (iPhone
// Safari, Firefox) by the site's QR reader worker (/profile-assets/site/assets/vendor/qr-reader-worker.js, the same file
// the guest's group scan uses, served from this app's own origin). The camera stops as soon as a code is read or the scan
// is closed. The cashier screen (cashier-app.tsx) then looks the card up by the token.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { freeCodeToken } from "../guest-card-share";

type Detector = { detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

// The waiter's order-code scan (order-code-scan.tsx) still shows only with BarcodeDetector: its dense dotted codes need
// the guest site's black-and-white frames to read in the worker, which this scan does not make.
export const canDetectCodes = () => typeof window !== "undefined" && "BarcodeDetector" in window;
export const canScanFreeCodes = () => typeof window !== "undefined" && ("BarcodeDetector" in window || "Worker" in window)
  && Boolean(navigator.mediaDevices?.getUserMedia);

const QR_WORKER = "/profile-assets/site/assets/vendor/qr-reader-worker.js";
type Reader = { read(video: HTMLVideoElement): Promise<string[]>; end(): void };

// BarcodeDetector where it exists; otherwise the reader worker, which gets each frame cut to 640 px
// ({ id, type: "decode", data: ImageData } answers { id, type: "qrResult", data }).
function qrReader(): Reader {
  if ("BarcodeDetector" in window) {
    const detector = new (window as unknown as { BarcodeDetector: DetectorClass }).BarcodeDetector({ formats: ["qr_code"] });
    return { read: async (video) => (await detector.detect(video)).map((code) => code.rawValue), end() {} };
  }
  const worker = new Worker(QR_WORKER);
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  let id = 0;
  let answer: (text: string[]) => void = () => undefined;
  worker.onmessage = (event: MessageEvent<{ id?: number; data?: string | null }>) => { if (event.data?.id === id) answer(event.data.data ? [event.data.data] : []); };
  worker.onerror = () => answer([]);
  return {
    read: (video) => new Promise((done) => {
      const width = video.videoWidth, height = video.videoHeight;
      if (!pen || !width || !height) { done([]); return; }
      const scale = Math.min(1, 640 / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      pen.drawImage(video, 0, 0, canvas.width, canvas.height);
      answer = done;
      worker.postMessage({ id: ++id, type: "decode", data: pen.getImageData(0, 0, canvas.width, canvas.height) });
    }),
    end: () => worker.terminate(),
  };
}

// accept: which codes this scan takes (the free-item token by default; the order scan, order-code-scan.tsx, passes its
// own reader and the line for any other code).
export function FreeCodeScanner({ ar, onCode, onCancel, accept = freeCodeToken, wrong }: { ar: boolean; onCode: (token: string) => void; onCancel: () => void;
  accept?: (raw: string) => string | null; wrong?: string }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState("");
  const [wrongCode, setWrongCode] = useState(false);
  const handled = useRef(onCode);
  handled.current = onCode;
  const reads = useRef(accept);
  reads.current = accept;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    let reader: Reader | null = null;
    const stop = () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); stream = null; reader?.end(); reader = null; };
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped || !video.current) { stop(); return; }
        video.current.srcObject = stream;
        await video.current.play().catch(() => undefined);
        const scanner = reader = qrReader();
        const look = async () => {
          if (stopped || !video.current) return;
          try {
            const codes = video.current.readyState >= 2 ? await scanner.read(video.current) : [];
            if (stopped) return;
            for (const code of codes) {
              const token = reads.current(code);
              if (token) { stop(); handled.current(token); return; }
            }
            if (codes.length) setWrongCode(true);
          } catch { /* a frame the detector could not read: try the next one */ }
          timer = window.setTimeout(() => void look(), 200);
        };
        void look();
      } catch {
        stop();
        setProblem(tr("The camera could not open. Allow the camera for this site, or find the card by phone number.",
          "تعذر فتح الكاميرا. اسمح باستخدام الكاميرا لهذا الموقع، أو ابحث عن البطاقة برقم الهاتف."));
      }
    })();
    return stop;
    // The scan runs once per opening; the language does not restart the camera.
  }, []);

  return (
    <section className="grid gap-3" aria-label={tr("Scan free-item code", "امسح كود الهدية")} data-testid="free-code-scanner">
      <p className="text-sm font-medium">{tr("Point the camera at the code on the guest's phone.", "وجّه الكاميرا إلى الكود على هاتف الضيف.")}</p>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : (
        <video ref={video} className="aspect-square w-full rounded-xl bg-black object-cover" muted playsInline aria-hidden="true" />
      )}
      {wrongCode && !problem && <p role="status" className="text-sm text-muted-foreground">{wrong ?? tr("That is not a free-item code.", "هذا ليس كود هدية.")}</p>}
      <Button type="button" variant="outline" className="h-12 text-base" onClick={onCancel}>{tr("Cancel", "إلغاء")}</Button>
    </section>
  );
}
