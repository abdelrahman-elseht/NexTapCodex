// Owns the live picture of one part of the owner's page on the screens that change it: drawn in the browser from what is
// being typed or picked (no save needed), scaled to the phone, with the part being changed marked and each part pressable.
// Excludes the rows under it and making the picture's HTML (picture-html.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useBrowserPreview } from "@/apps/owner/screens/onboarding/browser-preview";
import { cn } from "@/apps/shared/utils";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { pictureDocument, pictureHtml, updatePicture, type PictureCut } from "./picture-html";

const PAGE_WIDTH = 390;

/** A part the owner can press: where it sits in the drawn page and what a screen reader calls pressing it. `inset` draws
 *  its mark inside it, for a part that fills the picture. */
export type PicturePartSpec<Part extends string> = { part: Part; selector: string; label: string; inset?: boolean };

type Rect<Part> = { part: Part; x: number; y: number; width: number; height: number };

export type PagePictureProps<Part extends string> = {
  businessId: string;
  pageId: string;
  locale: Locale;
  model: ProfileModel;
  cut: PictureCut;
  testId: string;
  help: string;
  title: string;
  parts?: ReadonlyArray<PicturePartSpec<Part>>;
  /** The part whose row is open: outlined in the picture. */
  marked?: Part | null;
  /** Photos on their way up, shown at once from the phone's own copy. */
  pending?: ReadonlyArray<{ selector: string; url: string }>;
  maxHeight: string;
  onPress?: (part: Part) => void;
  /** Draw the part with its example cards, for a list that is still empty. */
  examples?: boolean;
  /** Shows the open card in the drawn part (slid to it, turned over); runs after each drawing and when it changes. */
  arrange?: ((doc: Document) => void) | undefined;
};

const NO_PARTS: ReadonlyArray<never> = [];

export function PagePicture<Part extends string>({ businessId, pageId, locale, model, cut, testId, help, title, parts = NO_PARTS, marked, pending = NO_PARTS, maxHeight, onPress, examples = false, arrange }: PagePictureProps<Part>) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const preview = useBrowserPreview({ active: true, model, businessId, pageId });
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const [height, setHeight] = useState(cut.head ? 420 : 216);
  const [scale, setScale] = useState(0.7);
  const [rects, setRects] = useState<Rect<Part>[]>([]);
  const uploading = pending.length > 0;
  const partsRef = useRef(parts);
  partsRef.current = parts;
  const arrangeRef = useRef(arrange);
  arrangeRef.current = arrange;
  const pendingKey = pending.map((photo) => photo.url).join(" ");
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const shown = doc?.querySelector(cut.target);
    if (!doc || !shown) return;
    setHeight(Math.ceil(shown.getBoundingClientRect().bottom) || 216);
    setRects(partsRef.current.flatMap(({ part, selector }) => {
      const found = doc.querySelector(selector)?.getBoundingClientRect();
      return found && found.width > 0 && found.height > 0 ? [{ part, x: found.x, y: found.y, width: found.width, height: found.height }] : [];
    }));
  }, [cut]);

  // The first drawing loads the frame; later ones change only the part, so nothing flashes while the owner types.
  const draw = preview.draw;
  const ready = preview.ready;
  useEffect(() => {
    if (!ready) return;
    const html = draw({ customer: !examples });
    const next = html ? pictureDocument(html, cut) : null;
    if (!next) { if (!first) setBroken(true); return; }
    setBroken(false);
    if (!first) { setFirst(pictureHtml(next)); return; }
    const shown = frame.current?.contentDocument;
    if (!loaded || !shown?.querySelector(cut.target)) return;
    updatePicture(shown, next, cut);
    for (const { selector, url } of pendingRef.current) {
      const image = shown.querySelector<HTMLImageElement>(selector);
      if (image) { image.removeAttribute("srcset"); image.src = url; }
    }
    arrangeRef.current?.(shown);
    measure();
  }, [ready, draw, cut, first, loaded, pendingKey, examples, measure]);

  // Another card opened or turned over in a picture already on screen. It is measured again once it has moved.
  useEffect(() => {
    const shown = frame.current?.contentDocument;
    if (!loaded || !arrange || !shown) return;
    arrange(shown);
    measure();
    const timer = window.setTimeout(measure, 800);
    return () => window.clearTimeout(timer);
  }, [arrange, loaded, measure]);

  // The box follows the phone's width, and stays under `maxHeight` of the screen.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const fit = () => {
      const limit = Number.parseFloat(getComputedStyle(element).maxHeight) || Number.POSITIVE_INFINITY;
      setScale(Math.min(element.parentElement!.clientWidth / PAGE_WIDTH, limit / height, 1) || 0.7);
    };
    fit();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    resize?.observe(element.parentElement!);
    return () => resize?.disconnect();
  }, [height, maxHeight]);

  if (preview.failed || broken) {
    return <p role="status" className="rounded-xl bg-muted p-4 text-center text-sm text-muted-foreground">{t("The picture of your page could not load. You can still change everything below.", "تعذر تحميل صورة صفحتك. يمكنك تغيير كل شيء بالأسفل.")}</p>;
  }
  return (
    <div className="grid justify-items-center">
      <div ref={box} dir="ltr" data-help={help} className="relative overflow-hidden rounded-2xl bg-muted" style={{ maxHeight, width: PAGE_WIDTH * scale, height: height * scale }} aria-busy={!loaded}>
        {first && (
          <iframe ref={frame} srcDoc={first} sandbox="allow-scripts allow-same-origin" tabIndex={-1} data-testid={testId} title={title} frameBorder="0"
            onLoad={() => { setLoaded(true); if (frame.current?.contentDocument) arrangeRef.current?.(frame.current.contentDocument); measure(); void frame.current?.contentDocument?.fonts?.ready.then(measure); }}
            className="pointer-events-none absolute top-0 left-0 block border-0" style={{ width: PAGE_WIDTH, height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
        )}
        {loaded && rects.map((rect) => {
          const spec = parts.find((one) => one.part === rect.part)!;
          return (
            <button key={rect.part} type="button" aria-label={spec.label} onClick={() => onPress?.(rect.part)}
              className={cn("absolute rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring", marked === rect.part && "outline-2 outline-background outline-dashed", marked === rect.part && spec.inset && "-outline-offset-8")}
              style={{ left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale }} />
          );
        })}
        {!loaded && <span aria-hidden="true" className="absolute inset-0 grid place-content-center"><LoaderCircle className="size-6 animate-spin text-muted-foreground" /></span>}
        {uploading && cut.head && (
          <div role="status" dir={locale === "ar" ? "rtl" : "ltr"} className="absolute inset-x-3 bottom-3 grid gap-2 rounded-xl bg-background p-3 text-sm font-semibold shadow">
            {t("Uploading your photo…", "جارٍ رفع صورتك…")}
            <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full w-full animate-pulse rounded-full bg-primary" /></span>
          </div>
        )}
      </div>
    </div>
  );
}
