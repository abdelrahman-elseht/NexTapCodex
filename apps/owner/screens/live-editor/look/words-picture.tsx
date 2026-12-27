// Owns the live picture above "Words on your page": the owner's page as it is on the phone, on the tab and at the word
// being looked at, which it marks, with the words changing as they are typed. Excludes where each word sits
// (word-places.ts) and the rows under it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useBrowserPreview } from "@/apps/owner/screens/onboarding/browser-preview";
import type { LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { rebasedProfile, type PageLanguage } from "@/workers/phase1-foundation/src/domain/profile-translations";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { arrangeWords, MARK_STYLE, stageOf } from "./word-places";
import type { WordTab } from "./words-list";

const WIDTH = 390;
const HEIGHT = 330;

/** The drawn page as a still picture that can be scrolled from outside: no intro, no offline worker, no "+ Add" cards. */
function pictureOf(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelector("#preloader")?.remove();
  doc.documentElement.removeAttribute("data-loading");
  for (const card of doc.querySelectorAll(".nextap-editor-add-card")) card.remove();
  // the editing bridge draws "Edit" buttons and talks to the editor's frame: this picture is only looked at
  for (const script of doc.querySelectorAll('script[src*="sw-register"], script[src*="/profile-assets/editor/"]')) script.remove();
  const style = doc.createElement("style");
  style.textContent = MARK_STYLE;
  doc.head.appendChild(style);
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}

export function WordsPicture({ businessId, pageId, locale, model, language, tab, word, texts, drawnBookNow }: {
  businessId: string; pageId: string; locale: Locale; model: ProfileModel; language: PageLanguage; tab: WordTab; word: LabelId | null;
  /** Every word as it reads now, what is being typed included. */
  texts: Partial<Record<LabelId, string>>;
  /** The services' button words as the page was drawn with them. */
  drawnBookNow: string;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const shown = useMemo(() => rebasedProfile(model, language), [model, language]);
  const preview = useBrowserPreview({ active: true, model: shown, businessId, pageId });
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stage = stageOf(word);
  const [page, setPage] = useState<{ html: string; stage: string; bookNow: string } | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [missing, setMissing] = useState(false);
  const [scale, setScale] = useState(0.6);
  const textsKey = JSON.stringify(texts);

  // Drawn once; a window or an opened list is a fresh copy, so the next word starts from a closed page.
  const { ready, draw } = preview;
  useEffect(() => {
    if (!ready || page?.stage === stage) return;
    const html = draw({ customer: false });
    if (html) setPage({ html: pictureOf(html), stage, bookNow: drawnBookNow });
  }, [ready, draw, stage, page, drawnBookNow]);

  const arrange = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body?.childElementCount) return;
    setMissing(!arrangeWords(doc, tab, word, JSON.parse(textsKey) as Partial<Record<LabelId, string>>, { bookNow: page?.bookNow ?? "" }));
  }, [tab, word, textsKey, page]);

  // The page's scripts draw the menu and the cart a moment after it loads, and a tab slides in.
  useEffect(() => {
    if (!loaded || page?.stage !== stage) return;
    arrange();
    const timers = [300, 900, 2000].map((wait) => window.setTimeout(arrange, wait));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [loaded, arrange, page, stage]);

  useEffect(() => {
    const element = box.current?.parentElement;
    if (!element) return;
    const fit = () => setScale(Math.min(element.clientWidth / WIDTH, (window.innerHeight * (window.innerHeight < 700 ? 0.24 : 0.32)) / HEIGHT, 1) || 0.6);
    fit();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    resize?.observe(element);
    return () => resize?.disconnect();
  }, []);

  if (preview.failed) {
    return <p role="status" className="rounded-xl bg-muted p-4 text-center text-sm text-muted-foreground">{t("The picture of your page could not load. You can still change everything below.", "تعذر تحميل صورة صفحتك. يمكنك تغيير كل شيء بالأسفل.")}</p>;
  }
  return (
    <div className="grid justify-items-center gap-1">
      <div ref={box} dir="ltr" data-help="list.picture" className="relative overflow-hidden rounded-2xl bg-muted" style={{ width: WIDTH * scale, height: HEIGHT * scale }} aria-busy={!loaded}>
        {page && (
          <iframe key={page.stage} ref={frame} srcDoc={page.html} sandbox="allow-scripts allow-same-origin" tabIndex={-1} data-testid="words-picture" title={t("Your page with these words", "صفحتك بهذه الكلمات")} frameBorder="0"
            onLoad={() => setLoaded((count) => count + 1)}
            className="pointer-events-none absolute top-0 left-0 block border-0" style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})`, transformOrigin: "top left" }} />
        )}
        {!loaded && <span aria-hidden="true" className="absolute inset-0 grid place-content-center"><LoaderCircle className="size-6 animate-spin text-muted-foreground" /></span>}
      </div>
      {word && missing && <p role="status" className="text-center text-sm text-muted-foreground">{t("This word is not on your page right now.", "هذه الكلمة ليست على صفحتك الآن.")}</p>}
    </div>
  );
}
