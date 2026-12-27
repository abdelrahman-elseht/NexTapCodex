// Owns the three preview checkpoints: the owner's real page, as the Worker renders it for guests, as built so far. The home page check
// shows the page; the catalog check adds a tab that opens an item's window (the first item's card is tapped inside the frame); the final
// check shows the whole page before publishing. A preview has nothing to fill, so it is never skipped. Switching the tabs opens or closes the
// item's window inside the loaded page, without loading it again (each load is a render on the Worker). Excludes the frame itself (site-frame.tsx).
import { useEffect, useRef, useState } from "react";
import type { OnboardingCopy } from "../copy";
import { pageSrc, SiteFrame, type FrameTarget } from "../site-frame";
import type { DrawOptions } from "../browser-preview";

export type CheckpointKind = "home" | "catalog" | "final";
type Props = { t: OnboardingCopy; kind: CheckpointKind; target: FrameTarget; nonce: number; ready: boolean; hasItems: boolean; /** Draws the page in the browser; null: the Worker's preview. */ draw?: ((options?: DrawOptions) => string | null) | null; /** The browser drawing is still loading (site-frame.tsx `waiting`). */ waiting?: boolean };

const CARD = '[data-md-trigger][aria-controls="item-sheet"]';
const CLOSE = "#sheet-close";
const TRIES = 20;

/** The page fills its menu after it loads, so the first item's card is looked for a few times before giving up. */
function openFirstItem(doc: Document, stop: { current: boolean }, tries = TRIES) {
  const card = doc.querySelector<HTMLElement>(CARD);
  if (card) { card.click(); return; }
  if (tries > 0 && !stop.current) window.setTimeout(() => openFirstItem(doc, stop, tries - 1), 250);
}

export function Checkpoint({ t, kind, target, nonce, ready, hasItems, draw = null, waiting = false }: Props) {
  const c = t.checkpoint;
  const [tab, setTab] = useState<"home" | "item">("home");
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  // The loaded page; a tab switch acts in it, and only a page without the item window's close button is loaded again.
  const doc = useRef<Document | null>(null);
  const [reload, setReload] = useState(0);
  // the guests' other language, when the drawn page's language switch is tapped (the Worker's preview follows its own link instead)
  // (switching the wizard's language drops that choice: the page opens in the new one)
  const [chosen, setChosen] = useState<{ viewer: string | undefined; lang: string } | null>(null);
  const lang = chosen && chosen.viewer === target.viewer ? chosen.lang : null;
  const choose = (id: "home" | "item") => {
    stop.current = false;
    setTab(id);
    const page = doc.current;
    if (!page || id === tab) return;
    if (id === "item" && hasItems) { openFirstItem(page, stop); return; }
    const close = page.querySelector<HTMLElement>(CLOSE);
    if (close) close.click(); else setReload((value) => value + 1);
  };
  const titles = { home: c.home.title, catalog: c.catalog.title, final: c.final.title };
  const showTabs = kind === "catalog";
  const itemTab = showTabs && tab === "item";
  return (
    <div className="grid gap-3" data-checkpoint={kind}>
      <h1 className="text-xl font-semibold leading-snug">{titles[kind]}</h1>
      {showTabs && (
        <div role="tablist" aria-label={c.catalog.title} className="grid grid-cols-2 gap-1.5">
          {(["home", "item"] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => choose(id)}
              className={`min-h-11 rounded-[10px] border text-sm font-semibold ${tab === id ? "border-foreground bg-foreground text-background" : "border-border"}`}>{c.catalog.tabs[id]}</button>
          ))}
        </div>
      )}
      {itemTab && !hasItems && <p className="text-sm text-muted-foreground">{c.noItem}</p>}
      {ready ? (
        <SiteFrame key={`${nonce}-${reload}-${lang ?? ""}`} src={pageSrc(target, { nonce, lang })} draw={draw ? () => draw({ lang }) : null} waiting={waiting} onLanguage={(next) => setChosen({ viewer: target.viewer, lang: next })} title={c.frame} loadingLabel={c.loading} className="h-[66svh] min-h-[420px] rounded-xl border"
          onLoaded={(loaded: Document) => { doc.current = loaded; if (itemTab && hasItems) { stop.current = false; openFirstItem(loaded, stop); } }} />
      ) : <p role="status" className="text-sm text-muted-foreground">{c.loading}</p>}
    </div>
  );
}
