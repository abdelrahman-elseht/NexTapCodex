// Owns the three preview checkpoints: the owner's real page, as the Worker renders it for guests, as built so far. The home page check
// shows the page; the catalog check adds a tab that opens an item's window (the first item's card is tapped inside the frame); the final
// check shows the whole page before publishing. A preview has nothing to fill, so it is never skipped. Excludes the frame itself (site-frame.tsx).
import { useEffect, useRef, useState } from "react";
import type { OnboardingCopy } from "../copy";
import { pageSrc, SiteFrame, type FrameTarget } from "../site-frame";

export type CheckpointKind = "home" | "catalog" | "final";
type Props = { t: OnboardingCopy; kind: CheckpointKind; target: FrameTarget; nonce: number; ready: boolean; hasItems: boolean };

const CARD = '[data-md-trigger][aria-controls="item-sheet"]';
const TRIES = 20;

/** The page fills its menu after it loads, so the first item's card is looked for a few times before giving up. */
function openFirstItem(doc: Document, stop: { current: boolean }, tries = TRIES) {
  const card = doc.querySelector<HTMLElement>(CARD);
  if (card) { card.click(); return; }
  if (tries > 0 && !stop.current) window.setTimeout(() => openFirstItem(doc, stop, tries - 1), 250);
}

export function Checkpoint({ t, kind, target, nonce, ready, hasItems }: Props) {
  const c = t.checkpoint;
  const [tab, setTab] = useState<"home" | "item">("home");
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  const titles = { home: c.home.title, catalog: c.catalog.title, final: c.final.title };
  const showTabs = kind === "catalog";
  const itemTab = showTabs && tab === "item";
  return (
    <div className="grid gap-3" data-checkpoint={kind}>
      <h1 className="text-xl font-semibold leading-snug">{titles[kind]}</h1>
      {showTabs && (
        <div role="tablist" aria-label={c.catalog.title} className="grid grid-cols-2 gap-1.5">
          {(["home", "item"] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { stop.current = false; setTab(id); }}
              className={`min-h-11 rounded-[10px] border text-sm font-semibold ${tab === id ? "border-foreground bg-foreground text-background" : "border-border"}`}>{c.catalog.tabs[id]}</button>
          ))}
        </div>
      )}
      {itemTab && !hasItems && <p className="text-sm text-muted-foreground">{c.noItem}</p>}
      {ready ? (
        <SiteFrame key={`${tab}-${nonce}`} src={pageSrc(target, { nonce })} title={c.frame} loadingLabel={c.loading} className="h-[66svh] min-h-[420px] rounded-xl border"
          {...(itemTab && hasItems ? { onLoaded: (doc: Document) => { stop.current = false; openFirstItem(doc, stop); } } : {})} />
      ) : <p role="status" className="text-sm text-muted-foreground">{c.loading}</p>}
    </div>
  );
}
