// Owns what a list screen does to its cards: the open card and what is typed in it, saving by itself (a new card once it
// has what it needs), move, remove, and Undo for the last of these. Every save goes through `update`.
// Excludes drawing the screen (list-screen.tsx) and what each card must hold (../validation.ts).
import { useEffect, useRef, useState } from "react";
import { pick } from "../copy";
import { blankBranch, blankFaq, blankReview, blankService, moveItem, removeItem } from "../model-updates";
import type { ProfileModel } from "../profile-model";
import { editValidation } from "../validation";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import { itemsOf, withItems, type Item, type ListView } from "./list-kinds";

export type OpenCard = { index: number; isNew: boolean; item: Item; /** Changes when the fields must be read again. */ visit: number };
type Change = (model: ProfileModel) => ProfileModel;

const BLANK: Record<ListView, () => Item> = { services: blankService, reviews: blankReview, branches: blankBranch, faq: blankFaq };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The list with `item` at `index`; an index at the end adds it. */
export function putItem(model: ProfileModel, section: ListView, index: number, item: Item): ProfileModel {
  const items = [...itemsOf(model, section)];
  items[index] = item;
  return withItems(model, section, items);
}

export function insertItem(model: ProfileModel, section: ListView, index: number, item: Item): ProfileModel {
  const items = [...itemsOf(model, section)];
  items.splice(index, 0, item);
  return withItems(model, section, items);
}

export function useList({ section, model, update, onSaved, locale, start, pageUnsaved }: {
  section: ListView;
  model: ProfileModel;
  /** Saves a change made to the page as it is now; true when the server took it. */
  update: (change: Change) => Promise<boolean>;
  onSaved: () => void;
  locale: "en" | "ar";
  /** The card open on arrival, when the owner pressed it on the page. */
  start?: number | "new" | undefined;
  /** The server did not take an earlier save, so Done sends the page again even with nothing new typed. */
  pageUnsaved?: (() => boolean) | undefined;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const visits = useRef(0);
  const opening = (index: number | "new"): OpenCard | null => {
    const items = itemsOf(model, section);
    if (index === "new") return { index: items.length, isNew: true, item: BLANK[section](), visit: ++visits.current };
    return items[index] ? { index, isNew: false, item: items[index], visit: ++visits.current } : null;
  };
  const [card, setCardState] = useState<OpenCard | null>(() => (start === undefined ? null : opening(start)));
  // Saving reads the card as it is this instant, before React draws again.
  const cardRef = useRef(card);
  const setCard = (next: OpenCard | null) => { cardRef.current = next; setCardState(next); };
  // What the page holds for the open card (a new one: how it opened), to tell what is not saved yet.
  const stored = useRef<Item | null>(card?.item ?? null);
  const [last, setLast] = useState<{ text: string; revert: Change; from?: number; to?: number } | null>(null);
  const [undone, setUndone] = useState(false);
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const failed = useRef(false);
  const modelRef = useRef(model);
  modelRef.current = model;

  function save(change: Change): Promise<boolean> {
    const answer = update((now) => (modelRef.current = change(now))).then((ok) => { failed.current = !ok; if (ok) onSaved(); return ok; });
    saving.current = answer;
    return answer;
  }

  const problemOf = (open: OpenCard) => editValidation(section, putItem(modelRef.current, section, open.index, open.item), open.index, locale);
  /** Something typed in the open card is not in the page. */
  const unsaved = () => Boolean(cardRef.current) && !same(cardRef.current!.item, stored.current);

  /** Saves what is in the open card; false when it cannot be saved as it is, or the server did not take it. */
  function flush(): Promise<boolean> {
    const open = cardRef.current;
    if (!open) return Promise.resolve(true);
    if (!unsaved()) {
      if (open.isNew) return Promise.resolve(false);
      return failed.current || pageUnsaved?.() ? save((now) => now) : saving.current;
    }
    if (problemOf(open)) return Promise.resolve(false);
    const before = stored.current!;
    const { index, isNew, item } = open;
    stored.current = item;
    if (isNew) setCard({ ...open, isNew: false });
    setUndone(false);
    setLast({
      text: isNew ? t("Added.", "تمت الإضافة.") : t("Saved.", "تم الحفظ."),
      revert: isNew ? (now) => removeItem(now, section, index) : (now) => putItem(now, section, index, before),
    });
    return save((now) => putItem(now, section, index, item));
  }

  function show(index: number | "new") {
    const next = opening(index);
    // Undo in a card is about that card only.
    setLast(null); setUndone(false);
    stored.current = next?.item ?? null;
    setCard(next);
  }
  const close = () => setCard(null);
  const type = (item: Item) => { const open = cardRef.current; if (open) setCard({ ...open, item }); };

  function move(step: -1 | 1) {
    const open = cardRef.current;
    if (!open || (unsaved() && problemOf(open))) return;
    void flush();
    const { index } = open;
    const to = index + step;
    if (to < 0 || to >= itemsOf(modelRef.current, section).length) return;
    setCard({ ...cardRef.current!, index: to });
    setUndone(false);
    setLast({ text: t("Moved.", "تم النقل."), revert: (now) => moveItem(now, section, to, step === 1 ? -1 : 1), from: to, to: index });
    void save((now) => moveItem(now, section, index, step));
  }

  function remove() {
    const open = cardRef.current;
    if (!open) return;
    const { index, isNew } = open;
    const removed = stored.current!;
    close();
    if (isNew) return;
    setUndone(false);
    setLast({ text: t("Removed.", "تم الحذف."), revert: (now) => insertItem(now, section, index, removed) });
    void save((now) => removeItem(now, section, index));
  }

  async function undo() {
    if (!last) return;
    setLast(null);
    const open = cardRef.current;
    if (open && last.to !== undefined && open.index === last.from) setCard({ ...open, index: last.to });
    if (await save(last.revert)) setUndone(true);
  }

  // Undo, or the version another phone saved, changes the card under its fields: read it again.
  useEffect(() => {
    const open = cardRef.current;
    if (!open || open.isNew) return;
    const saved = itemsOf(model, section)[open.index];
    if (same(saved, stored.current)) return;
    stored.current = saved ?? null;
    setCard(saved ? { ...open, item: saved, visit: ++visits.current } : null);
  }, [model]);

  // The phone's own Back leaves without a box losing focus first.
  const leaving = useRef(flush);
  leaving.current = flush;
  useEffect(() => () => { if (cardRef.current) void leaving.current(); }, []);
  useSaveOnPageLeave(() => unsaved() && flush());

  return { card, last, undone, problem: card ? problemOf(card) : null, unsaved, show, close, type, flush, move, remove, undo };
}
