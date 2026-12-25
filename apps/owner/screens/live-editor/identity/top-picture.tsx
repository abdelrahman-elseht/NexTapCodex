// Owns the picture on the name, logo and cover screen: the real top of the owner's page, drawn in the browser from what is
// being typed or picked (no save needed), scaled to the phone, with the part being changed marked and each part pressable.
// Excludes the rows under it (identity-screen.tsx) and making the picture's HTML (picture-html.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useBrowserPreview } from "@/apps/owner/screens/onboarding/browser-preview";
import { cn } from "@/apps/shared/utils";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { PICTURE_PARTS, pictureDocument, pictureHtml, updatePicture, type PicturePart } from "./picture-html";

const PAGE_WIDTH = 390;

type Rect = { part: PicturePart; x: number; y: number; width: number; height: number };

export type TopPictureProps = {
  businessId: string;
  pageId: string;
  locale: Locale;
  model: ProfileModel;
  /** The part whose row is open: outlined in the picture. */
  marked: PicturePart | null;
  /** A photo on its way up, shown at once from the phone's own copy. */
  pending: { logo?: string; cover?: string };
  /** Lower while the owner types, so the box and the keyboard fit under it. */
  maxHeight: string;
  onPress: (part: PicturePart) => void;
};

export function TopPicture({ businessId, pageId, locale, model, marked, pending, maxHeight, onPress }: TopPictureProps) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const preview = useBrowserPreview({ active: true, model, businessId, pageId });
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const [height, setHeight] = useState(420);
  const [scale, setScale] = useState(0.7);
  const [rects, setRects] = useState<Rect[]>([]);
  const uploading = Boolean(pending.logo || pending.cover);

  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const hero = doc?.querySelector(".site-hero");
    if (!doc || !hero) return;
    setHeight(Math.ceil(hero.getBoundingClientRect().bottom) || 420);
    setRects(PICTURE_PARTS.flatMap(([part, selector]) => {
      const found = doc.querySelector(selector)?.getBoundingClientRect();
      return found && found.width > 0 && found.height > 0 ? [{ part, x: found.x, y: found.y, width: found.width, height: found.height }] : [];
    }));
  }, []);

  // The first drawing loads the frame; later ones change only its top, so nothing flashes while the owner types.
  const draw = preview.draw;
  const ready = preview.ready;
  useEffect(() => {
    if (!ready) return;
    const html = draw();
    const next = html ? pictureDocument(html) : null;
    if (!next) { if (!first) setBroken(true); return; }
    if (!first) { setFirst(pictureHtml(next)); return; }
    const shown = frame.current?.contentDocument;
    if (!loaded || !shown?.querySelector(".site-hero")) return;
    updatePicture(shown, next);
    for (const [url, selector] of [[pending.logo, ".site-hero-logo"], [pending.cover, ".site-hero-cover img"]] as const) {
      const image = url ? shown.querySelector<HTMLImageElement>(selector) : null;
      if (image) { image.removeAttribute("srcset"); image.src = url!; }
    }
    measure();
  }, [ready, draw, first, loaded, pending.logo, pending.cover, measure]);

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
  const names: Record<PicturePart, string> = {
    cover: t("Change the cover photo", "تغيير صورة الغلاف"), logo: t("Change the logo", "تغيير الشعار"), name: t("Change the name", "تغيير الاسم"),
    location: t("Change the location", "تغيير الموقع"), rating: t("Change the rating", "تغيير التقييم"),
  };
  return (
    <div className="grid justify-items-center">
      <div ref={box} dir="ltr" data-help="identity.picture" className="relative overflow-hidden rounded-2xl bg-muted" style={{ maxHeight, width: PAGE_WIDTH * scale, height: height * scale }} aria-busy={!loaded}>
        {first && (
          <iframe ref={frame} srcDoc={first} sandbox="allow-scripts allow-same-origin" tabIndex={-1} data-testid="identity-picture" title={t("The top of your page", "أعلى صفحتك")} frameBorder="0"
            onLoad={() => { setLoaded(true); measure(); void frame.current?.contentDocument?.fonts?.ready.then(measure); }}
            className="pointer-events-none absolute top-0 left-0 block border-0" style={{ width: PAGE_WIDTH, height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
        )}
        {loaded && rects.map((rect) => (
          <button key={rect.part} type="button" aria-label={names[rect.part]} onClick={() => onPress(rect.part)}
            className={cn("absolute rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring", marked === rect.part && "outline-2 outline-background outline-dashed", marked === rect.part && rect.part === "cover" && "-outline-offset-8")}
            style={{ left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale }} />
        ))}
        {!loaded && <span aria-hidden="true" className="absolute inset-0 grid place-content-center"><LoaderCircle className="size-6 animate-spin text-muted-foreground" /></span>}
        {uploading && (
          <div role="status" dir={locale === "ar" ? "rtl" : "ltr"} className="absolute inset-x-3 bottom-3 grid gap-2 rounded-xl bg-background p-3 text-sm font-semibold shadow">
            {t("Uploading your photo…", "جارٍ رفع صورتك…")}
            <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full w-full animate-pulse rounded-full bg-primary" /></span>
          </div>
        )}
      </div>
    </div>
  );
}
