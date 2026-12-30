// Owns a product's Save changes button, which changes in place (idle, saving, saved, failed), each product's save state,
// and how a whole-draft save ends: a revision refusal (sendDraft) and typing done while it ran (keepTypedSince).
import { useRef, useState } from "react";
import { Check, EyeOff, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { OwnerConflictError } from "../../api";
import { tidy, toCatalogPayload, type CatalogDraft, type Locale } from "./catalog-model";

/** The shortest time the spinner shows, so a quick save is still seen (owner, 2026-12-23). */
export const MIN_SAVING_MS = 400;

/** No entry means idle. `published`: the saved changes were published since, so "Only you see it" no longer holds. */
export type SaveState = { status: "saving" } | { status: "saved"; published?: boolean } | { status: "failed"; reason: string };
/** Resolves true when saved; otherwise it has told `refused` why. */
type Save = (refused: (reason: string) => void) => Promise<boolean>;

type Stored = CatalogDraft & { revision: number };

/** The stored draft holds someone else's change, so nothing was written; `stored` is what it holds now (merge-draft.ts). */
export class ChangedElsewhere<T extends Stored = Stored> extends Error {
  constructor(readonly stored: T) { super("catalog_changed_elsewhere"); }
}

/** What a save of this draft would store, so that the Worker's filled-in defaults and key order do not count. */
export const content = (draft: CatalogDraft) => JSON.stringify(tidy({ ...toCatalogPayload(draft), menuTimes: draft.menuTimes }));

/**
 * Sends the whole draft. A revision refusal can be the owner's own doing (a save that arrived but whose answer was lost),
 * so the stored draft is read: the same as sent is saved; the same as an earlier unanswered save is sent over again on
 * its revision; anything else is someone else's change: nothing is written (ChangedElsewhere). `unanswered` lives as
 * long as the loaded draft.
 */
export async function sendDraft<T extends Stored>({ draft, revision, unanswered, put, read }: {
  draft: CatalogDraft; revision: number; unanswered: Set<string>;
  put: (revision: number) => Promise<T>; read: () => Promise<T>;
}): Promise<T> {
  const sent = content(draft);
  for (let from = revision; ;) {
    try {
      const saved = await put(from);
      unanswered.clear();
      return saved;
    } catch (error) {
      if (!(error instanceof OwnerConflictError && error.code === "revision_conflict")) { unanswered.add(sent); throw error; }
      const stored = await read();
      const held = content(stored);
      if (held === sent) { unanswered.clear(); return stored; }
      if (stored.revision === from) throw error;
      if (!unanswered.has(held)) { unanswered.clear(); throw new ChangedElsewhere(stored); }
      from = stored.revision;
    }
  }
}

/**
 * A save's answer names each photo without its type (only reading the menu adds it), and a photo with no type is not
 * drawn: the types known on screen are put back.
 */
export function keepPhotoTypes<T extends Stored>(saved: T, ...shown: CatalogDraft[]): T {
  const types = new Map(shown.flatMap((draft) => [...draft.products, ...draft.categories])
    .flatMap((item) => item.imageAssetId && item.imageContentType ? [[item.imageAssetId, item.imageContentType] as const] : []));
  const typed = <I extends CatalogDraft["products"][number] | CatalogDraft["categories"][number]>(item: I): I => {
    const type = item.imageAssetId ? types.get(item.imageAssetId) : undefined;
    return type && !item.imageContentType ? { ...item, imageContentType: type } : item;
  };
  const photoTypes = Object.assign({}, ...shown.map((draft) => draft.photoTypes), saved.photoTypes) as NonNullable<CatalogDraft["photoTypes"]>;
  return { ...saved, categories: saved.categories.map(typed), products: saved.products.map(typed), ...(Object.keys(photoTypes).length ? { photoTypes } : {}) };
}

/**
 * The stored draft, keeping what the owner changed on screen while the request ran (that was not sent), and each
 * product's "Sold out today", which a save's answer does not carry. A switch used during the save is such a change, so
 * what it set wins.
 */
export function keepTypedSince<T extends Stored>(saved: T, sentFrom: T, now: T | null): T {
  const shown = now ?? sentFrom;
  const typed = new Map(shown.products.filter((product) => !sentFrom.products.includes(product)).map((product) => [product.id, product]));
  const soldOut = new Map(shown.products.map((product) => [product.id, product.soldOutUntilUtc]));
  return { ...saved, categories: shown.categories === sentFrom.categories ? saved.categories : shown.categories,
    ...(shown.menuTimes === sentFrom.menuTimes ? {} : { menuTimes: shown.menuTimes }),
    products: saved.products.map((product) => {
      const until = soldOut.get(product.id);
      return typed.get(product.id) ?? (until ? { ...product, soldOutUntilUtc: until } : product);
    }) };
}

export function useProductSaves() {
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const running = useRef(new Set<string>());
  const editedMeanwhile = useRef(new Set<string>());

  const put = (id: string, state?: SaveState) => setStates((current) => {
    const next = { ...current };
    if (state) next[id] = state; else delete next[id];
    return next;
  });
  const update = (change: (state: SaveState, id: string) => SaveState | undefined) => setStates((current) => {
    const entries = Object.entries(current).map(([id, state]) => [id, change(state, id)] as const);
    if (entries.every(([id, next]) => next === current[id])) return current;
    return Object.fromEntries(entries.filter((entry): entry is [string, SaveState] => Boolean(entry[1])));
  });

  async function run(id: string, save: Save) {
    if (running.current.has(id)) return;
    running.current.add(id); editedMeanwhile.current.delete(id);
    put(id, { status: "saving" });
    let reason = "";
    const [saved] = await Promise.all([save((words) => { reason = words; }), new Promise((done) => setTimeout(done, MIN_SAVING_MS))]);
    running.current.delete(id);
    // What was typed while the request ran was not sent, so that product is not "Saved".
    put(id, !saved ? { status: "failed", reason } : editedMeanwhile.current.has(id) ? undefined : { status: "saved" });
  }

  return {
    states,
    run,
    /** This button's save is running: `run` would do nothing. */
    busy: (id: string) => running.current.has(id),
    /** The owner changed this product: its button goes back to "Save changes" (after the request, if one is running). */
    edited(id: string) {
      // Read from the current state: a photo upload can report its change from an older render.
      if (running.current.has(id)) editedMeanwhile.current.add(id);
      else update((state, key) => key === id ? undefined : state);
    },
    /** A save sends the whole draft, so a product that failed before is stored now too. */
    draftSaved() { update((state) => state.status === "failed" ? undefined : state); },
    draftPublished() { update((state) => state.status === "saved" ? { ...state, published: true } : state); },
    reset() { setStates({}); },
  };
}

type Props = { state: SaveState | undefined; locale: Locale; disabled: boolean; onSave: () => void };

/** One button in one size for every state. The line under it keeps its space, so nothing around it moves. */
export function SaveChanges({ state, locale, disabled, onSave }: Props) {
  const text = (en: string, ar: string) => locale === "en" ? en : ar;
  const status = state?.status ?? "idle";
  const failed = state?.status === "failed";
  const onlyYou = state?.status === "saved" && !state.published;
  return <div className="grid gap-1.5">
    <Button type="button" size="touch-lg" variant={failed ? "outline" : "default"} data-help="catalog.product.save" data-help-state={status}
      className={cn("w-full text-base font-semibold", failed && "border-destructive text-destructive hover:text-destructive")}
      // While saving it stays focused and at full colour; a press does nothing.
      disabled={disabled || status === "saving"} focusableWhenDisabled={status === "saving"}
      aria-label={status === "saving" ? text("Saving…", "جارٍ الحفظ…") : undefined} onClick={onSave}>
      {status === "saving" ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" />
        : status === "saved" ? <><Check aria-hidden="true" />{text("Saved", "تم الحفظ")}</>
        : failed ? <><RotateCw aria-hidden="true" />{text("Not saved. Try again", "لم يُحفظ. حاول مرة أخرى")}</>
        : text("Save changes", "حفظ التغييرات")}
    </Button>
    {/* The only announcement of a product's save: the page's own notice stays empty for it. */}
    <p aria-live="polite" aria-atomic="true" className={cn("min-h-15 text-center text-sm leading-5 min-[360px]:min-h-10", failed ? "text-destructive" : "text-muted-foreground")}>
      {state?.status === "saved" && <span className="sr-only">{text("Saved.", "تم الحفظ.")} </span>}
      {onlyYou && <><EyeOff aria-hidden="true" className="me-1.5 inline size-4 align-text-bottom" />{text("Only you see it until you publish", "لا يراه غيرك حتى تنشر")}</>}
      {state?.status === "failed" && <><span className="sr-only">{text("Not saved.", "لم يُحفظ.")} </span>{state.reason}</>}
    </p>
  </div>;
}
