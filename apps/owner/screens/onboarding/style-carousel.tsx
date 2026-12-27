// Owns the style screen's swiped preview (the style looked at with its two neighbours; swipe, arrow keys or a tap on a neighbour) and the
// strip of small pages under it. Only those three frames and the strip's frames near the screen are mounted, never all 37.
// Excludes which styles are listed (steps/style.tsx) and the frames (site-frame.tsx).
import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { DrawOptions } from "./browser-preview";
import type { OnboardingCopy } from "./copy";
import { pageSrc, ScaledSiteFrame, type FrameTarget } from "./site-frame";
import type { Locale } from "./types";

export type StyleFrames = { t: OnboardingCopy; target: FrameTarget; nonce: number; ready: boolean; draw: ((options?: DrawOptions) => string | null) | null; waiting: boolean };

/** One style's small page: the loading words until the draft behind it is saved. */
export function StylePage({ id, frames, height, release = false }: { id: string; frames: StyleFrames; height: number; release?: boolean }) {
  const { t, target, nonce, ready, draw, waiting } = frames;
  if (!ready) return <p role="status" className="grid place-content-center bg-muted p-1 text-center text-[11px] text-muted-foreground" style={{ aspectRatio: `390 / ${height}` }}>{t.styles.loading}</p>;
  return <ScaledSiteFrame src={pageSrc(target, { template: id, nonce })} draw={draw ? () => draw({ template: id }) : null} waiting={waiting} release={release}
    title={t.styles.cardLabel(siteTemplate(id).nameEn)} loadingLabel={t.styles.loading} retryLabel={t.styles.failed} height={height} />;
}

type Props = { frames: StyleFrames; locale: Locale; ids: readonly string[]; current: string; onSelect: (id: string) => void };

export function StyleCarousel({ frames, locale, ids, current, onSelect }: Props) {
  const { t } = frames;
  const index = ids.indexOf(current);
  const rtl = locale === "ar";
  const touch = useRef<number | null>(null);
  const move = (direction: 1 | -1) => { const next = ids[index + direction]; if (next) onSelect(next); };
  const shown = [ids[index - 1], current, ids[index + 1]];
  return (
    <div role="group" aria-label={t.styles.carousel} tabIndex={0} data-testid="style-carousel" className="-mx-4 flex items-center justify-center gap-3 overflow-hidden pb-1 pt-3.5 outline-offset-[-2px]"
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        move((event.key === "ArrowRight") === rtl ? -1 : 1);
      }}
      onTouchStart={(event) => { touch.current = event.touches[0]?.clientX ?? null; }}
      onTouchEnd={(event) => {
        if (touch.current === null) return;
        const delta = (event.changedTouches[0]?.clientX ?? touch.current) - touch.current;
        touch.current = null;
        if (Math.abs(delta) > 40) move(((delta < 0 ? 1 : -1) * (rtl ? -1 : 1)) as 1 | -1);
      }}>
      {shown.map((id, position) => {
        if (!id) return <span key={`end-${position}`} aria-hidden="true" className="w-[136px] shrink-0" />;
        const centre = position === 1;
        return (
          <div key={id} data-template={id} data-picked={centre} className={centre ? "relative w-[168px] shrink-0 rounded-[18px] border-[3px] border-foreground p-[3px]" : "relative w-[136px] shrink-0 opacity-70"}>
            <div className="overflow-hidden rounded-[12px]"><StylePage id={id} frames={frames} height={520} /></div>
            {centre
              ? <span aria-hidden="true" className="absolute -end-3.5 -top-3.5 z-10 flex size-7 items-center justify-center rounded-full bg-foreground text-background ring-2 ring-background"><Check className="size-4" /></span>
              : <button type="button" aria-label={t.styles.show(siteTemplate(id).nameEn)} onClick={() => onSelect(id)} className="absolute inset-0 rounded-[12px]" />}
          </div>
        );
      })}
    </div>
  );
}

export function StyleStrip({ frames, ids, current, onSelect }: Omit<Props, "locale">) {
  const list = useRef<HTMLUListElement>(null);
  // the style looked at stays in sight in the strip (only the strip scrolls, never the screen)
  useEffect(() => {
    const box = list.current, item = box?.querySelector<HTMLElement>('[data-current="true"]');
    if (!box?.scrollBy || !item) return;
    const outer = box.getBoundingClientRect(), inner = item.getBoundingClientRect();
    if (inner.left < outer.left || inner.right > outer.right) box.scrollBy({ left: inner.left + inner.width / 2 - outer.left - outer.width / 2 });
  }, [current, ids]);
  return (
    <ul ref={list} aria-label={frames.t.styles.strip} data-testid="style-strip" className="-mx-4 flex gap-3 overflow-x-auto px-4 py-1">
      {ids.map((id) => {
        const on = id === current;
        return (
          <li key={id} data-current={on} className="relative w-16 shrink-0">
            <span className={`block rounded-[10px] ${on ? "outline-3 outline-offset-2 outline-foreground" : ""}`}><span className="block overflow-hidden rounded-[9px]"><StylePage id={id} frames={frames} height={536} release /></span></span>
            <span dir="ltr" className={`mt-1.5 block break-words text-center text-[11.5px] leading-tight ${on ? "font-bold" : "text-muted-foreground"}`}>{siteTemplate(id).nameEn}</span>
            <button type="button" aria-pressed={on} aria-label={siteTemplate(id).nameEn} data-style={id} onClick={() => onSelect(id)} className="absolute inset-0 rounded-[10px]" />
          </li>
        );
      })}
    </ul>
  );
}
