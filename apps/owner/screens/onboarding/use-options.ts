// Owns the options step's state: on opening it loads the saved catalog and asks for suggested add-on groups (names only, never a price; asked ahead
// from the media and catalog check steps and reused when the sections and names have not changed, P14),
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

/** The suggestion calls for one catalog, started ahead (P14) and reused when the step opens on the same sections and names. */
type Ahead = { key: string; suggestions: Promise<Awaited<ReturnType<typeof suggestAddOns>> | null>; times: Promise<Awaited<ReturnType<typeof suggestPrepTimes>>> };
const prepInput = (grouped: ReturnType<typeof sectionsOf>, language: Language) => grouped.slice(0, 40).map((section) => ({ key: section.key, title: section.title,
  items: section.products.slice(0, 12).map((product) => product.title[language] || product.title.en || product.title.ar) }));
/** The suggestion inputs of a catalog and their key: calls asked ahead are reused only for the same key. */
export const inputsOf = (current: CatalogState, language: Language) => {
  const input = suggestInput(current, language), prep = prepInput(sectionsOf(current, language), language);
  return { input, prep, key: JSON.stringify([input, prep]) };
};
export function askAhead(ctx: EditorContext, current: CatalogState, language: Language): Ahead {
  const { input, prep, key } = inputsOf(current, language);
  return {
    key,
    // null: the suggestions call failed (the step offers Try again)
    suggestions: suggestAddOns(ctx.businessId, ctx.pageId, input).catch(() => null),
    times: suggestPrepTimes(ctx.businessId, ctx.pageId, prep).catch(() => []),
  };
}

/** `ahead`: the owner is on a step before this one with the menu saved (media, catalog check), so the slow suggestion calls start now and are ready when the step opens (P14). */
export function useOptionsStep({ ctx, active, language, ahead = false }: { ctx: EditorContext; active: boolean; language: Language; ahead?: boolean }) {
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
  const early = useRef<Ahead | null>(null);

  useEffect(() => {
    if (!ahead || active || loaded.current || early.current) return;
    // a placeholder at once, so a second render does not ask twice; the real calls replace it once the catalog is read
    const placeholder: Ahead = { key: "", suggestions: Promise.resolve(null), times: Promise.resolve([]) };
    early.current = placeholder;
    loadCatalog(ctx).then((current) => {
      if (early.current === placeholder && current.products.length) early.current = askAhead(ctx, current, language);
    }).catch(() => { if (early.current === placeholder) early.current = null; });
  }, [ahead, active, ctx, language]);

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
        // The calls started ahead are used when the sections and names are still the same; otherwise they are asked now.
        const calls = early.current && early.current.key === inputsOf(current, language).key ? early.current : askAhead(ctx, current, language);
        early.current = null;
        // The "ready in" times are independent of the add-ons: a failure of either leaves the other as it is.
        const prepLoaded = calls.times.then((times) => { if (live) setPrep(prepRowsOf(grouped, times, language)); });
        const answered = await calls.suggestions;
        if (!answered && live) setSuggestFailed(true);
        const suggestions = answered ?? [];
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
        return found ? { ...card, applyTo: found.applyTo, tooBig: found.tooBig, finished: found.group } : null;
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
