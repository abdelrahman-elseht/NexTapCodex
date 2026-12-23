// Owns the cashier's camera scan of a guest's free-item code (the QR on the guest's /b/<slug>/free page): the rear
// camera in a video element, the browser's BarcodeDetector, and the token read from the code (guest-card-share.ts
// freeCodeToken). The camera stops as soon as a code is read or the scan is closed. Shown only where BarcodeDetector
// exists (canScanFreeCodes); the cashier screen (cashier-app.tsx) then looks the card up by the token.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { freeCodeToken } from "../guest-card-share";

type Detector = { detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

export const canScanFreeCodes = () => typeof window !== "undefined" && "BarcodeDetector" in window;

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
    const stop = () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); stream = null; };
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped || !video.current) { stop(); return; }
        video.current.srcObject = stream;
        await video.current.play().catch(() => undefined);
        const detector = new (window as unknown as { BarcodeDetector: DetectorClass }).BarcodeDetector({ formats: ["qr_code"] });
        const look = async () => {
          if (stopped || !video.current) return;
          try {
            const codes = video.current.readyState >= 2 ? await detector.detect(video.current) : [];
            for (const code of codes) {
              const token = reads.current(code.rawValue);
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
      <p className="text-sm font-medium">{tr("Point the camera at the code on the guest's phone.", "وجّه الكاميرا إلى الكود على هاتف العميل.")}</p>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : (
        <video ref={video} className="aspect-square w-full rounded-xl bg-black object-cover" muted playsInline aria-hidden="true" />
      )}
      {wrongCode && !problem && <p role="status" className="text-sm text-muted-foreground">{wrong ?? tr("That is not a free-item code.", "هذا ليس كود هدية.")}</p>}
      <Button type="button" variant="outline" className="h-12 text-base" onClick={onCancel}>{tr("Cancel", "إلغاء")}</Button>
    </section>
  );
}
