// Owns the full page: the demo business with the owner's own name, logo, cover and area (demo-page.ts), in one style, over the whole
// screen. The owner pages through the listed styles (arrows, the arrow keys, or a swipe along the bars), closes it back to where they
// were, or uses the style shown. When the demo cannot be drawn here, or its guard did not run
// inside it, it shows the owner's own page, as before. Excludes saving the choice
// (the screen confirms it, then the one-time choice) and the frame (site-frame.tsx).
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { OnboardingCopy } from "./copy";
import { pageSrc, SiteFrame, type FrameTarget } from "./site-frame";
import { DEMO_SANDBOX, demoGuarded } from "./demo-guard";
import type { DemoInput } from "./demo-page";
import type { DrawOptions } from "./browser-preview";
import type { Locale } from "./types";

/** What the demo needs beside the style: the draft, the Worker's preview facts and the owner's name and area; null until the facts are read. */
export type DemoFacts = Omit<DemoInput, "template"> | null;
type DemoModule = typeof import("./demo-page");

type Props = {
  t: OnboardingCopy; locale: Locale; target: FrameTarget; nonce: number; draw?: ((options?: DrawOptions) => string | null) | null; waiting?: boolean;
  /** Changes the drawn demo before it is shown (the new setup takes the page's opening off it). */
  tidy?: (html: string) => string;
  demo: DemoFacts; ids: readonly string[]; index: number; listLabel: string; onIndex: (index: number) => void; onClose: () => void; /** Left out for a style already chosen. */ onChoose?: (id: string) => void;
};

/** The demo drawing code, loaded when the full page opens; "failed" leaves the owner's own page. */
function useDemoModule(): DemoModule | "failed" | null {
  const [module, setModule] = useState<DemoModule | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    import("./demo-page").then((loaded) => { if (live) setModule(() => loaded); }, () => { if (live) setModule("failed"); });
    return () => { live = false; };
  }, []);
  return module;
}

function drawDemo(module: DemoModule, facts: DemoInput): string | null {
  try { return module.demoPageHtml(facts); } catch { return null; }
}

export function StylePreview({ t, locale, target, nonce, draw = null, waiting = false, tidy, demo, ids, index, listLabel, onIndex, onClose, onChoose }: Props) {
  const id = ids[index] ?? ids[0]!;
  const template = siteTemplate(id);
  const demoModule = useDemoModule();
  // the guard did not run inside a drawn demo: no demo from then on
  const [unguarded, setUnguarded] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const touchStart = useRef<number | null>(null);
  const rtl = locale === "ar";
  const step = (direction: 1 | -1) => { const next = index + direction; if (next >= 0 && next < ids.length) onIndex(next); };
  // Arrow keys follow the reading direction: in Arabic the next style is to the left.
  const latest = useRef({ step, onClose, rtl });
  latest.current = { step, onClose, rtl };
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); latest.current.onClose(); }
      else if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); latest.current.step((event.key === "ArrowRight") === latest.current.rtl ? -1 : 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = previousOverflow; opener?.focus?.(); };
  }, []);
  const swipe = {
    onTouchStart: (event: React.TouchEvent) => { touchStart.current = event.touches[0]?.clientX ?? null; },
    onTouchEnd: (event: React.TouchEvent) => {
      if (touchStart.current === null) return;
      const delta = (event.changedTouches[0]?.clientX ?? touchStart.current) - touchStart.current;
      touchStart.current = null;
      if (Math.abs(delta) > 40) step(((delta < 0 ? 1 : -1) * (rtl ? -1 : 1)) as 1 | -1);
    },
  };
  // the demo once its code and the page's facts are here; the owner's own page when either cannot be had
  const module = demoModule === "failed" || unguarded ? null : demoModule;
  const loading = waiting || demoModule === null;
  const drawn = !loading && module && demo ? drawDemo(module, { ...demo, template: id }) : null;
  const html = drawn !== null && tidy ? tidy(drawn) : drawn;
  const own = !loading && html === null;
  return (
    <div role="dialog" aria-modal="true" aria-label={t.styles.previewTitle} dir={rtl ? "rtl" : "ltr"} data-testid="style-preview" className="fixed inset-0 z-50 mx-auto flex max-w-xl flex-col bg-background">
      <div className="flex items-center gap-1 border-b px-2 py-1.5" {...swipe}>
        <Button ref={closeButton} type="button" variant="ghost" size="touch-icon" aria-label={t.styles.closePreview} onClick={onClose}><X aria-hidden="true" /></Button>
        <div className="grid min-w-0 flex-1 justify-items-center text-center">
          <bdi dir="ltr" className="max-w-full truncate text-sm font-semibold">{template.nameEn}</bdi>
          <span aria-live="polite" className="text-xs text-muted-foreground">{listLabel} · {t.styles.previewCount(index + 1, ids.length)}</span>
        </div>
        <Button type="button" variant="ghost" size="touch-icon" aria-label={t.styles.previous} disabled={index === 0} onClick={() => step(-1)}><ChevronLeft aria-hidden="true" className="rtl:rotate-180" /></Button>
        <Button type="button" variant="ghost" size="touch-icon" aria-label={t.styles.next} disabled={index === ids.length - 1} onClick={() => step(1)}><ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Button>
      </div>
      <SiteFrame key={`${id}-${own ? "own" : "demo"}-${demo?.language ?? ""}`} src={pageSrc(target, { template: id, nonce })} draw={html !== null ? () => html : own && draw ? () => draw({ template: id }) : null}
        waiting={loading} sandbox={DEMO_SANDBOX} onLoaded={(loaded) => { if (html !== null && !demoGuarded(loaded)) setUnguarded(true); }} title={t.styles.cardLabel(template.nameEn)} loadingLabel={t.styles.loading} className="min-h-0 flex-1" />
      <div className="grid gap-2 border-t px-4 pb-4 pt-2.5" {...swipe}>
        {html !== null && <p className="text-center text-xs text-muted-foreground">{t.styles.yours}</p>}
        {onChoose && <Button type="button" size="touch" className="h-[52px] w-full rounded-xl text-base font-semibold" onClick={() => onChoose(id)}>{t.styles.use}</Button>}
      </div>
    </div>
  );
}
