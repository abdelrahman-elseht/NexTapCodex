// Owns the cashier's camera scan of a guest's free-item code (the QR on the guest's /b/<slug>/free page): the rear
// camera in a video element, the reader (qr-reader.ts: BarcodeDetector, or the reader worker on iPhone and Firefox), and
// the token read from the code (guest-card-share.ts freeCodeToken). The camera and the reader stop as soon as a code is
// read or the scan is closed, and opening one scan closes the other. After some seconds with nothing read, a line says how
// to hold the code and how to go on by hand. Shown where one of the two readers can run (canScanFreeCodes); the cashier
// screen (cashier-app.tsx) then looks the card up by the token.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { freeCodeToken } from "../guest-card-share";
import { qrReader, type QrReader } from "./qr-reader";

export const canScanFreeCodes = () => typeof window !== "undefined"
  && ("BarcodeDetector" in window || (typeof Worker === "function" && typeof navigator.mediaDevices?.getUserMedia === "function"));

/** With nothing read for this long, the screen says what to try. */
export const SLOW_SCAN_MS = 8000;
// one camera at a time: both scans are on the cashier screen
let closeOpen: (() => void) | null = null;

// accept: which codes this scan takes (the free-item token by default; the order scan, order-code-scan.tsx, passes its
// own reader, the line for any other code, and how to go on without the camera).
export function FreeCodeScanner({ ar, onCode, onCancel, accept = freeCodeToken, wrong, byHand }: { ar: boolean; onCode: (token: string) => void; onCancel: () => void;
  accept?: (raw: string) => string | null; wrong?: string; byHand?: string }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState("");
  const [wrongCode, setWrongCode] = useState(false);
  const [slow, setSlow] = useState(false);
  const orElse = byHand ?? tr("find the card by phone number", "ابحث عن البطاقة برقم الهاتف");
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  const handled = useRef(onCode);
  handled.current = onCode;
  const reads = useRef(accept);
  reads.current = accept;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let reader: QrReader | null = null;
    let timer = 0;
    let slowTimer = 0;
    let stopped = false;
    const stop = () => { stopped = true; window.clearTimeout(timer); window.clearTimeout(slowTimer); stream?.getTracks().forEach((track) => track.stop()); stream = null; reader?.end(); reader = null; };
    const close = () => cancel.current();
    closeOpen?.();
    closeOpen = close;
    void (async () => {
      try {
        // a large picture: a phone's usual 640 x 480 is too few pixels for an order's code
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (stopped || !video.current) { stop(); return; }
        video.current.srcObject = stream;
        await video.current.play().catch(() => undefined);
        // closed while the picture was starting: no reader to make
        if (stopped) return;
        slowTimer = window.setTimeout(() => setSlow(true), SLOW_SCAN_MS);
        reader = qrReader(() => {
          stop();
          setProblem(tr("The code reader could not load. Check the connection, then tap Cancel and scan again.",
            "تعذر تحميل قارئ الكود. تأكد من الاتصال، ثم اضغط إلغاء وامسح مرة أخرى."));
        });
        const look = async () => {
          if (stopped || !video.current) return;
          try {
            const codes = video.current.readyState >= 2 && reader ? await reader.read(video.current) : [];
            for (const code of codes) {
              const token = reads.current(code);
              if (token) { stop(); handled.current(token); return; }
            }
            if (codes.length) setWrongCode(true);
          } catch { /* a frame the reader could not read: try the next one */ }
          timer = window.setTimeout(() => void look(), 100);
        };
        void look();
      } catch {
        stop();
        setProblem(tr(`The camera could not open. Allow the camera for this site, or ${orElse}.`,
          `تعذر فتح الكاميرا. اسمح باستخدام الكاميرا لهذا الموقع، أو ${orElse}.`));
      }
    })();
    return () => { stop(); if (closeOpen === close) closeOpen = null; };
    // The scan runs once per opening; the language does not restart the camera.
  }, []);

  return (
    <section className="grid gap-3" aria-label={tr("Scan free-item code", "امسح كود الهدية")} data-testid="free-code-scanner">
      <p className="text-sm font-medium">{tr("Point the camera at the code on the guest's phone.", "وجّه الكاميرا إلى الكود على هاتف العميل.")}</p>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : (
        <video ref={video} className="aspect-square w-full rounded-xl bg-black object-cover" muted playsInline aria-hidden="true" />
      )}
      {wrongCode && !problem && <p role="status" className="text-sm text-muted-foreground">{wrong ?? tr("That is not a free-item code.", "هذا ليس كود هدية.")}</p>}
      {slow && !wrongCode && !problem && <p role="status" className="text-sm text-muted-foreground">{tr(`Not reading yet? Let the code fill most of the picture and turn up the guest's screen brightness, or ${orElse}.`,
        `لم تتم القراءة بعد؟ قرّب الهاتف حتى يملأ الكود معظم الصورة وارفع سطوع شاشة العميل، أو ${orElse}.`)}</p>}
      <Button type="button" variant="outline" className="h-12 text-base" onClick={onCancel}>{tr("Cancel", "إلغاء")}</Button>
    </section>
  );
}
