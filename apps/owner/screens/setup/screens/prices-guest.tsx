// Owns "As guests see it" on the "prices" screen: the owner's own page drawn in the browser, its item window opened on one
// item. The page does nothing real here (the full-page demo's guard). It is read after the menu is saved, so it shows
// what was just typed. Excludes the drawing itself (browser-preview.ts, the Worker's preview-page.ts).
import { useEffect, useMemo, useRef, useState } from "react";
import { LoadingState } from "@/apps/shared/data-state";
import { PAGE_PARTS } from "../../live-editor/picture/page-parts";
import { languageSwitchHash, loadPreviewRenderer, useBrowserPreview } from "../../onboarding/browser-preview";
import { DEMO_SANDBOX, withDemoGuard } from "../../onboarding/demo-guard";
import { useSetup, useStepFrame } from "../step";

/** What a guest can press in the window without leaving the picture of it. */
const PRESSABLE = [PAGE_PARTS.itemChoice, PAGE_PARTS.itemMore, PAGE_PARTS.itemNote, PAGE_PARTS.itemFewer, PAGE_PARTS.itemMoreOf].join();
const PHONE_WIDTH = 375;

export function GuestView({ itemId, onBack, onDone }: { itemId: string; onBack: () => void; onDone: () => void }) {
  const { businessId, pageId, locale, model } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const browser = useBrowserPreview({ active: true, model, businessId, pageId });
  const [renderer, setRenderer] = useState<Awaited<ReturnType<typeof loadPreviewRenderer>> | null>(null);
  useEffect(() => {
    let live = true;
    loadPreviewRenderer().then((module) => { if (live) setRenderer(() => module); }, () => undefined);
    return () => { live = false; };
  }, []);

  useStepFrame({ title: t("As guests see it", "كما يراه العميل"), bare: true, onBack, primary: t("Looks right", "هذا مناسب"), skip: t("Change something", "غيّر شيئًا"), onSkip: onBack, onPrimary: () => { onDone(); return false; } });

  const context = browser.context;
  const catalog = context?.catalog;
  const shown = catalog?.products.find((product) => product.id === itemId);
  const html = useMemo(() => {
    if (!renderer || !context || !catalog || !shown) return null;
    // first in its section, so its card is one the page draws
    const first = { ...catalog, products: [shown, ...catalog.products.filter((product) => product !== shown)] };
    try {
      const page = renderer.previewPageHtml(model as unknown as Parameters<typeof renderer.previewPageHtml>[0], { ...context, catalog: first }, { customer: true, viewer: locale, languageSwitchHref: languageSwitchHash });
      return page && withDemoGuard(page);
    } catch { return null; }
  }, [renderer, context, catalog, shown, model, locale]);

  // The page builds its menu only when asked for, so: press the menu's tab, wait for the item's card, press it. Until the
  // window is open the page stays out of sight. Only a real finger is stopped from leaving the window.
  const [opened, setOpened] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearInterval(timer.current), []);
  function open(doc: Document) {
    doc.getElementById("preloader")?.remove();
    doc.documentElement.removeAttribute("data-loading");
    doc.addEventListener("click", (event) => {
      if (event.isTrusted && !(event.target as Element | null)?.closest?.(PRESSABLE)) { event.preventDefault(); event.stopPropagation(); }
    }, true);
    doc.addEventListener("keydown", (event) => { if (event.key === "Escape") event.preventDefault(); }, true);
    window.clearInterval(timer.current);
    let tries = 0, asked = false;
    timer.current = window.setInterval(() => {
      tries += 1;
      const tab = doc.querySelector<HTMLElement>(PAGE_PARTS.menuTab);
      if (!asked && tab) { asked = true; tab.click(); }
      const card = [...doc.querySelectorAll<HTMLElement>(PAGE_PARTS.itemCard)].find((one) => one.dataset.i === itemId);
      card?.click();
      const shownNow = Boolean(doc.querySelector(`${PAGE_PARTS.itemSheet}[open]`));
      if (shownNow || tries > 40) { window.clearInterval(timer.current); setOpened(true); }
    }, 250);
  }

  // drawn as wide as an ordinary phone and scaled to the room, so a small phone shows the whole window too
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!box) return;
    const measure = () => setRoom({ width: box.clientWidth, height: box.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(box);
    return () => watcher.disconnect();
  }, [box]);
  const scale = room.width ? Math.min(1, room.width / PHONE_WIDTH) : 1;

  if (browser.failed || (context && !shown)) {
    return (
      <p role="status" className="rounded-2xl bg-muted p-4 text-sm text-muted-foreground" data-guest="none">
        {browser.failed ? t("The picture of your page could not load.", "تعذر تحميل صورة صفحتك.") : t("Guests do not see this item. It is hidden or in no section.", "لا يرى العملاء هذا الصنف. هو مخفي أو بلا قسم.")}
      </p>
    );
  }
  if (!html) return <LoadingState />;
  return (
    <div ref={setBox} data-help="tour.setup.prices.seen" className="relative min-h-[26rem] flex-1 overflow-hidden rounded-2xl border" data-guest="page">
      {!opened && <div className="absolute inset-0 grid place-items-center"><LoadingState /></div>}
      <iframe srcDoc={html} sandbox={DEMO_SANDBOX} title={t("The item as guests see it", "الصنف كما يراه العميل")} data-testid="setup-item-guest" className={`absolute top-0 left-0 block origin-top-left border-0 ${opened ? "" : "opacity-0"}`}
        style={{ width: `${100 / scale}%`, height: `${100 / scale}%`, transform: `scale(${scale})` }}
        onLoad={(event) => { const doc = event.currentTarget.contentDocument; if (doc) open(doc); }} />
    </div>
  );
}
