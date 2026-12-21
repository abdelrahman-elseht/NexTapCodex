// Owns the options step's state: on opening it loads the saved catalog and asks for suggested add-on groups (names only, never a price),
// holds the cards the owner ticks and edits, and on Continue checks each ticked card's names with the menu finish route (validators, no model)
// and saves the catalog with the groups added to the items they apply to. It also holds the "ready in" time per section (suggested by the model or its default,
// red until the owner confirms, an optional time per item) and writes it as the items' "Ready in" fact in the same save. Excludes the rules (options.ts) and the layout (steps/options.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { loadCatalog, saveCatalog, type CatalogState } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { finishAddOns, suggestAddOns, suggestPrepTimes, type AddOnGroup } from "./api";
import { applyPrepRows, prepRowsOf, type PrepRow } from "./prep-times";
import { applyCards, blankCard, cardOf, cardReady, optionsBytesOf, ownAddOn, sectionsOf, suggestInput, type AddOnCard } from "./options";

export type OptionsPhase = "idle" | "loading" | "ready";
export type OptionsError = "invalid" | "failed" | null;
type Language = "ar" | "en";

export function useOptionsStep({ ctx, active, language }: { ctx: EditorContext; active: boolean; language: Language }) {
  const [phase, setPhase] = useState<OptionsPhase>("idle");
  const [cards, setCards] = useState<AddOnCard[]>([]);
  const [sections, setSections] = useState<Array<{ key: string; title: string }>>([]);
  const [prep, setPrep] = useState<PrepRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<OptionsError>(null);
  // The suggestions call failed (down, timed out): the step says so with Try again, instead of the "no suggestions" line (run 3, P4).
  const [suggestFailed, setSuggestFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const catalog = useRef<CatalogState | null>(null);
  const sources = useRef(new Map<string, AddOnGroup>());
  const loaded = useRef(false);

  useEffect(() => {
    if (!active || loaded.current) return;
    loaded.current = true;
    let live = true;
    setPhase("loading");
    (async () => {
      try {
        const current = await loadCatalog(ctx);
        catalog.current = current;
        const grouped = sectionsOf(current, language);
        if (live) setSections(grouped.map((section) => ({ key: section.key, title: section.title })));
        if (!current.products.length) return;
        // The "ready in" times are independent of the add-ons: a failure of either leaves the other as it is.
        const prepLoaded = suggestPrepTimes(ctx.businessId, ctx.pageId, grouped.slice(0, 40).map((section) => ({ key: section.key, title: section.title, items: section.products.slice(0, 12).map((product) => product.title[language] || product.title.en || product.title.ar) })))
          .catch(() => []).then((times) => { if (live) setPrep(prepRowsOf(grouped, times, language)); });
        const suggestions = await suggestAddOns(ctx.businessId, ctx.pageId, suggestInput(current, language)).catch(() => { if (live) setSuggestFailed(true); return []; });
        suggestions.forEach((suggestion) => sources.current.set(suggestion.group.id, suggestion.group));
        if (live) setCards(suggestions.map((suggestion) => cardOf(suggestion, grouped.find((section) => section.key === suggestion.categoryKey)?.title ?? "", language)));
        await prepLoaded;
      } catch { /* no catalog or no suggestions: the owner can still add an option by hand */ } finally { if (live) setPhase("ready"); }
    })();
    return () => { live = false; };
  }, [active, ctx, language]);

  /** Try again after a failed suggestions call: asks once more and adds what comes back, keeping the owner's own cards. */
  const retrySuggestions = useCallback(async () => {
    const current = catalog.current;
    if (!current || retrying) return;
    setRetrying(true); setSuggestFailed(false);
    try {
      const grouped = sectionsOf(current, language);
      const suggestions = await suggestAddOns(ctx.businessId, ctx.pageId, suggestInput(current, language));
      suggestions.forEach((suggestion) => sources.current.set(suggestion.group.id, suggestion.group));
      const added = suggestions.map((suggestion) => cardOf(suggestion, grouped.find((section) => section.key === suggestion.categoryKey)?.title ?? "", language));
      setCards((cardsNow) => [...cardsNow.filter((card) => card.own), ...added]);
    } catch { setSuggestFailed(true); } finally { setRetrying(false); }
  }, [ctx, language, retrying]);

  const change = useCallback((uid: string, patch: Partial<AddOnCard>) => setCards((current) => current.map((card) => (card.uid === uid ? { ...card, ...patch } : card))), []);
  /** Typing in a card marks it edited, so its own words (in the page's language) are what gets saved. */
  const edit = useCallback((uid: string, patch: Partial<AddOnCard>) => change(uid, { ...patch, edited: true }), [change]);
  const addOwn = useCallback(() => {
    const first = sectionsOf(catalog.current ?? { categories: [], products: [] }, language)[0];
    if (!first) return;
    setCards((current) => [...current, blankCard(first.key, first.title, language, first.products.map((product) => product.id))]);
  }, [language]);
  /** Moves an own card to another section: it applies to that section's items. */
  const moveTo = useCallback((uid: string, key: string) => {
    const section = sectionsOf(catalog.current ?? { categories: [], products: [] }, language).find((item) => item.key === key);
    if (section) change(uid, { categoryKey: key, sectionTitle: section.title, applyTo: section.products.map((product) => product.id), tooBig: [] });
  }, [change, language]);
  const remove = useCallback((uid: string) => setCards((current) => current.filter((card) => card.uid !== uid)), []);

  /** A section's time, chosen by the owner: confirmed from then on. Its own overrides stay. */
  const setPrepMinutes = useCallback((key: string, minutes: number) => setPrep((current) => current.map((row) => (row.key === key ? { ...row, minutes, confirmed: true } : row))), []);
  const confirmPrep = useCallback((key: string) => setPrep((current) => current.map((row) => (row.key === key ? { ...row, confirmed: true } : row))), []);
  /** One item's own time (`null`: the section's again). */
  const setPrepItem = useCallback((key: string, id: string, minutes: number | null) => setPrep((current) => current.map((row) => {
    if (row.key !== key) return row;
    const overrides = { ...row.overrides };
    delete overrides[id];
    return { ...row, confirmed: true, overrides: minutes === null || minutes === row.minutes ? overrides : { ...overrides, [id]: minutes } };
  })), []);

  /** Saves the ticked cards and the "ready in" times; resolves to true when the owner may move on (nothing to save also counts). */
  const save = useCallback(async (): Promise<boolean> => {
    const ticked = cards.filter((card) => card.ticked);
    const base = catalog.current;
    if (!base) return true;
    const timed = applyPrepRows(base, prep);
    const timesChanged = timed.products.some((product, index) => product !== base.products[index]);
    if (!ticked.length && !timesChanged) return true;
    if (ticked.some((card) => !cardReady(card))) { setError("invalid"); return false; }
    setSaving(true); setError(null);
    try {
      const itemsOf = (key: string) => (sectionsOf(base, language).find((section) => section.key === key)?.products ?? []).map((product) => ({ key: product.id, optionsBytes: Math.max(2, optionsBytesOf(product)) }));
      const checked = await Promise.all(ticked.map(async (card) => {
        const found = (await finishAddOns(ctx.businessId, ctx.pageId, [ownAddOn(card, itemsOf)])).find((entry) => entry.categoryKey === card.categoryKey);
        return found ? { ...card, applyTo: found.applyTo, tooBig: found.tooBig } : null;
      }));
      if (checked.some((card) => card === null)) { setError("invalid"); return false; }
      const next = applyPrepRows(ticked.length ? applyCards(base, checked as AddOnCard[], sources.current, language) : base, prep);
      const revision = await saveCatalog(ctx, base, next);
      catalog.current = { ...next, revision };
      return true;
    } catch { setError("failed"); return false; } finally { setSaving(false); }
  }, [cards, prep, ctx, language]);

  return { phase, cards, sections, prep, saving, error, suggestFailed, retrying, retrySuggestions, change, edit, addOwn, moveTo, remove, setPrepMinutes, confirmPrep, setPrepItem, save };
}
