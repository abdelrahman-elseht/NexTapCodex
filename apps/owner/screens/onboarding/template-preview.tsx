// Owns the full-screen style preview: the owner's real page, as the Worker renders it for guests, in one style, over the whole screen.
// The owner pages through the styles (arrows, the arrow keys, or a swipe along the bars), closes it, or chooses the style shown.
// Excludes saving the choice (the screen confirms it, then the one-time choice) and the frame (site-frame.tsx).
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { OnboardingCopy } from "./copy";
import { pageSrc, SiteFrame, type FrameTarget } from "./site-frame";
import type { DrawOptions } from "./browser-preview";
import type { Locale } from "./types";

type Props = { t: OnboardingCopy; locale: Locale; target: FrameTarget; nonce: number; draw?: ((options?: DrawOptions) => string | null) | null; waiting?: boolean; ids: readonly string[]; index: number; picked: string | null; onIndex: (index: number) => void; onClose: () => void; onChoose: (id: string) => void };

export function StylePreview({ t, locale, target, nonce, draw = null, waiting = false, ids, index, picked, onIndex, onClose, onChoose }: Props) {
  const id = ids[index] ?? ids[0]!;
  const template = siteTemplate(id);
  const closeButton = useRef<HTMLButtonElement>(null);
  const touchStart = useRef<number | null>(null);
  const rtl = locale === "ar";
  const step = (direction: 1 | -1) => { const next = index + direction; if (next >= 0 && next < ids.length) onIndex(next); };
  // Arrow keys follow the reading direction: in Arabic the next style is to the left.
  const stepRef = useRef(step); stepRef.current = step;
  useEffect(() => {
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      else if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); stepRef.current((event.key === "ArrowRight") === rtl ? -1 : 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = previousOverflow; };
  }, [onClose, rtl]);
  const swipe = {
    onTouchStart: (event: React.TouchEvent) => { touchStart.current = event.touches[0]?.clientX ?? null; },
    onTouchEnd: (event: React.TouchEvent) => {
      if (touchStart.current === null) return;
      const delta = (event.changedTouches[0]?.clientX ?? touchStart.current) - touchStart.current;
      touchStart.current = null;
      if (Math.abs(delta) > 40) step(((delta < 0 ? 1 : -1) * (rtl ? -1 : 1)) as 1 | -1);
    },
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={t.styles.previewTitle} dir={rtl ? "rtl" : "ltr"} data-testid="style-preview" className="fixed inset-0 z-50 mx-auto flex max-w-xl flex-col bg-background">
      <div className="flex items-center gap-1 border-b px-2 py-1.5" {...swipe}>
        <Button ref={closeButton} type="button" variant="ghost" size="touch-icon" aria-label={t.styles.closePreview} onClick={onClose}><X aria-hidden="true" /></Button>
        <div className="grid min-w-0 flex-1 justify-items-center text-center">
          <bdi dir="ltr" className="max-w-full truncate text-sm font-semibold">{template.nameEn}</bdi>
          <span aria-live="polite" className="text-xs text-muted-foreground">{t.styles.previewCount(index + 1, ids.length)}</span>
        </div>
        <Button type="button" variant="ghost" size="touch-icon" aria-label={t.styles.previous} disabled={index === 0} onClick={() => step(-1)}><ChevronLeft aria-hidden="true" className="rtl:rotate-180" /></Button>
        <Button type="button" variant="ghost" size="touch-icon" aria-label={t.styles.next} disabled={index === ids.length - 1} onClick={() => step(1)}><ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Button>
      </div>
      <SiteFrame key={id} src={pageSrc(target, { template: id, nonce })} draw={draw ? () => draw({ template: id }) : null} waiting={waiting} title={t.styles.cardLabel(template.nameEn)} loadingLabel={t.styles.loading} className="min-h-0 flex-1" />
      <div className="border-t px-4 pb-4 pt-2.5" {...swipe}>
        <Button type="button" size="touch" className="h-[52px] w-full rounded-xl text-base font-semibold" onClick={() => onChoose(id)}>{picked === id ? t.styles.picked : t.styles.choose}</Button>
      </div>
    </div>
  );
}
