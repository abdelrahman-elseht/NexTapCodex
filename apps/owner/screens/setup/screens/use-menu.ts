// Owns the menu the new setup is building: the catalog draft (the same one the Products screen edits, GET and PUT
// /catalog), saved after each change, and taking in the reading of the menu photos when it arrives. What the catalog cannot
// hold (what the reader doubted, what "keep apart" brings back) stays in this browser. Every menu screen of the setup may
// use it; only one at a time. Excludes the rules (menu-model.ts, menu-flavours.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import type { CatalogDraft, CatalogOption, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { loadCatalog, saveCatalog, type CatalogState } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import { batchCatalogRows } from "@/apps/owner/screens/live-editor/editors/catalog-import";
import type { FlavourFamily } from "@/workers/phase1-foundation/src/onboarding/flavour-families";
import { useReading } from "../reading";
import { useSetup } from "../step";
import { looseExtras } from "./menu-choices";
import type { Joined } from "./menu-flavours";
import type { Moved } from "./menu-lists";
import { takeReading, unreadPages, type Doubt, type Lang } from "./menu-model";

export type MenuMarks = {
  /** Items came from the menu photos. */
  read: boolean;
  /** The owner started the menu by hand. */
  hand: boolean;
  /** Menu pages read. */
  pages: number;
  /** Rows of the reading already in the menu, so a page read again adds nothing twice. */
  taken: string[];
  /** Item id to what the reader doubted: the prices screen puts these first. */
  unsure: Record<string, Doubt[]>;
  joined: Joined;
  apart: FlavourFamily[];
  /** Items the flavours screen has already looked at: it joins only new ones by itself. */
  seen: string[];
  /** Ticked section ideas, by idea. */
  ideas: Record<string, Moved>;
  /** Ideas whose section the owner merged or deleted: not suggested again. */
  dismissed: string[];
  /** Pages that could not be read, until the owner has answered. */
  unclear: { pages: number[]; total: number } | null;
  /** Items the menu had no room for. */
  over: number;
  /** The menu's "Extras" that no item was named for: the choices screen offers them. */
  extras: CatalogOption[];
};

const NONE: MenuMarks = { read: false, hand: false, pages: 0, taken: [], unsure: {}, joined: {}, apart: [], seen: [], ideas: {}, dismissed: [], unclear: null, over: 0, extras: [] };
const marksKey = (businessId: string, pageId: string) => `nextap.owner.setup.menu.${businessId}.${pageId}`;

export function readMenuMarks(store: Pick<Storage, "getItem"> | null, businessId: string, pageId: string): MenuMarks {
  try {
    const saved = JSON.parse(store?.getItem(marksKey(businessId, pageId)) ?? "null") as Partial<MenuMarks> | null;
    return { ...NONE, ...saved };
  } catch { return NONE; }
}

/** The saves under way for a page: a screen opened meanwhile waits for them before it reads the menu. */
const saving = new Map<string, Promise<unknown>>();
type Change = (draft: CatalogDraft) => CatalogDraft;

export function useMenu() {
  const { businessId, pageId, ctx, locale, model } = useSetup();
  const reading = useReading();
  const language: Lang = model.language === "ar" ? "ar" : "en";
  const store = typeof localStorage === "undefined" ? null : localStorage;
  const [menu, setMenu] = useState<CatalogDraft | null>(null);
  const [marks, setMarksState] = useState(() => readMenuMarks(store, businessId, pageId));
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<CatalogDraft | null>(null);
  const server = useRef<CatalogState | null>(null);
  const unsaved = useRef<Change[]>([]);
  const marksNow = useRef(marks);
  const ctxNow = useRef(ctx);
  ctxNow.current = ctx;

  const mark = useCallback((change: (marks: MenuMarks) => MenuMarks) => {
    marksNow.current = change(marksNow.current);
    setMarksState(marksNow.current);
    try { store?.setItem(marksKey(businessId, pageId), JSON.stringify(marksNow.current)); } catch { /* storage full: the menu itself is saved */ }
  }, [store, businessId, pageId]);

  const show = useCallback((draft: CatalogDraft) => { latest.current = draft; setMenu(draft); }, []);

  useEffect(() => {
    let current = true;
    setProblem("");
    (saving.get(pageId) ?? Promise.resolve()).then(() => loadCatalog(ctxNow.current)).then((loaded) => {
      if (!current) return;
      server.current = loaded;
      show(loaded);
    }, (error) => { if (current) setProblem(error instanceof Error ? error.message : String(error)); });
    return () => { current = false; };
  }, [businessId, pageId, attempt, show]);

  /** Adds `work` to the page's saves; true when it was saved. */
  const queue = useCallback((work: () => Promise<boolean>) => {
    setBusy((count) => count + 1);
    const next = (saving.get(pageId) ?? Promise.resolve()).then(work, work).finally(() => setBusy((count) => count - 1));
    saving.set(pageId, next.catch(() => false));
    return next;
  }, [pageId]);

  /** Saves what is on screen; when it cannot (changed elsewhere, no network), reads the menu again, puts the changes on top and tries once more. */
  const push = useCallback(async (): Promise<boolean> => {
    if (!server.current || !latest.current || !unsaved.current.length) return true;
    for (let again = 0; again < 2; again += 1) {
      const count = unsaved.current.length;
      const draft = latest.current;
      try {
        const revision = await saveCatalog(ctxNow.current, server.current, draft);
        server.current = { ...draft, revision };
        unsaved.current = unsaved.current.slice(count);
        setProblem("");
        return true;
      } catch (error) {
        if (again) { setProblem(error instanceof Error ? error.message : String(error)); return false; }
        try {
          server.current = await loadCatalog(ctxNow.current);
          show(unsaved.current.reduce((list, change) => change(list), server.current as CatalogDraft));
        } catch { /* the second try says why */ }
      }
    }
    return false;
  }, [show]);

  /** Shows the change at once and saves it. A change must give the same result when made again on a newer menu. */
  const change = useCallback((next: Change) => {
    if (!latest.current) return Promise.resolve(false);
    show(next(latest.current));
    unsaved.current.push(next);
    return queue(push);
  }, [show, queue, push]);

  /** Waits for the saves; tries again one that failed. */
  const flush = useCallback(() => queue(push), [queue, push]);

  // The reading of the menu photos goes into the menu once, when all of it has arrived.
  const read = reading.menuBusy ? null : reading.menu;
  const takenIn = useRef<unknown>(null);
  const takenCall = useRef(reading.menuTaken);
  takenCall.current = reading.menuTaken;
  const loaded = menu !== null;
  useEffect(() => {
    if (!read || !loaded || takenIn.current === read || !latest.current || !server.current) return;
    takenIn.current = read;
    const result = takeReading(latest.current, read, language, new Set(marksNow.current.taken));
    const pages = unreadPages(read.images);
    const done = () => {
      mark((now) => ({
        ...now, read: now.read || result.added.length > 0, pages: Math.max(now.pages, read.images.length), taken: [...new Set([...now.taken, ...result.keys])],
        unsure: { ...now.unsure, ...result.unsure }, over: result.over, unclear: pages.length ? { pages, total: read.images.length } : null,
        extras: [...new Map([...now.extras, ...looseExtras(read)].map((group) => [JSON.stringify(group.values), group])).values()],
      }));
      takenCall.current();
    };
    if (!result.added.length) { done(); return; }
    show(result.draft);
    // in batches, as the menu importer saves, so no one save carries too many new items
    void queue(async () => {
      let shown: CatalogProduct[] = result.draft.products.filter((product) => !result.added.includes(product));
      try {
        for (const batch of batchCatalogRows(result.added)) {
          shown = [...shown, ...batch];
          const draft = { ...result.draft, products: shown, categories: result.draft.categories };
          const revision = await saveCatalog(ctxNow.current, server.current!, draft);
          server.current = { ...draft, revision };
        }
        done();
        setProblem("");
        return true;
      } catch (error) {
        takenIn.current = null;
        setProblem(error instanceof Error ? error.message : String(error));
        return false;
      }
    });
  }, [read, loaded, language, mark, queue, show, attempt]);

  /** Reads the menu again after a failure (a reading not yet saved is tried again). */
  const retry = useCallback(() => { takenIn.current = null; unsaved.current = []; setMenu(null); latest.current = null; setAttempt((value) => value + 1); }, []);

  return {
    /** The menu, or null while it loads. */
    menu, marks, mark, change, flush, retry, problem, saving: busy > 0, language, locale,
    /** A reading is here and not yet in the menu. */
    arriving: Boolean(reading.menu) || reading.menuBusy,
  };
}

export type Menu = ReturnType<typeof useMenu>;
