// Owns the offers step's state: on opening it lists the offers already running or scheduled (ticked to start with) and derives a few
// suggestions from the saved catalog (unticked), and on Continue ends the running offers the owner unticked and saves the suggestions
// the owner ticked, each through the existing offers requests. Nothing ticked means no new offer. Excludes the rules (offers.ts) and the layout (steps/offers.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { endOffer, listOffers, saveOffer, type OfferSchedule } from "@/apps/owner/screens/live-editor/editors/offers-api";
import { loadCatalog } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { offerIdeas, windowOf, type OfferIdea } from "./offers";

export type OffersPhase = "idle" | "loading" | "ready";

export function useOffersStep({ ctx, active }: { ctx: EditorContext; active: boolean }) {
  const [phase, setPhase] = useState<OffersPhase>("idle");
  const [running, setRunning] = useState<OfferSchedule[]>([]);
  const [ideas, setIdeas] = useState<OfferIdea[]>([]);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const loaded = useRef(false);
  // A suggestion saved by an earlier press is never saved twice if a later one fails.
  const saved = useRef(new Set<string>());

  useEffect(() => {
    if (!active || loaded.current) return;
    loaded.current = true;
    let live = true;
    setPhase("loading");
    Promise.all([listOffers(ctx).catch(() => []), loadCatalog(ctx).then(offerIdeas, () => [])]).then(([offers, suggested]) => {
      if (!live) return;
      setRunning(offers); setKept(new Set(offers.map((offer) => offer.id))); setIdeas(suggested);
    }).finally(() => { if (live) setPhase("ready"); });
    return () => { live = false; };
  }, [active, ctx]);

  const flip = (set: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>, id: string) =>
    set((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const toggleRunning = useCallback((id: string) => flip(setKept, id), []);
  const toggleIdea = useCallback((id: string) => flip(setTicked, id), []);

  /** Resolves to true when the owner may move on. */
  const save = useCallback(async (): Promise<boolean> => {
    setSaving(true); setFailed(false);
    try {
      for (const offer of running.filter((item) => !kept.has(item.id))) { await endOffer(ctx, offer); setRunning((current) => current.filter((item) => item.id !== offer.id)); }
      // the ticked ideas are saved together (one Worker request, apps/owner/api-batch.ts); one that fails stays unsaved for the next try
      const toSave = ideas.filter((item) => ticked.has(item.id) && !saved.current.has(item.id));
      const results = await Promise.allSettled(toSave.map((idea) => saveOffer(ctx, null, idea.draft, windowOf(idea, new Date()))));
      results.forEach((result, index) => { if (result.status === "fulfilled") saved.current.add(toSave[index]!.id); });
      if (results.some((result) => result.status === "rejected")) throw new Error("offer_not_saved");
      return true;
    } catch { setFailed(true); return false; } finally { setSaving(false); }
  }, [ctx, running, kept, ideas, ticked]);

  return { phase, running, ideas, kept, ticked, saving, failed, toggleRunning, toggleIdea, save };
}
