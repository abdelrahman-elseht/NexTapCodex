// Owns what "From your menu" does (add-from-menu.tsx): which category's window is open, the save of the ticked items into
// it, and the 10 seconds of Undo after. The save itself is the screen's own draft save (index.tsx).
import { useEffect, useState } from "react";
import { putInCategory, takeFromCategory, type CatalogProduct, type Locale } from "./catalog-model";
import { UNDO_MS } from "./use-held-delete";

type Added = { categoryId: string; ids: ReadonlySet<string>; words: Record<Locale, string> };

export function useFromMenu({ products, save, said, locale }: {
  products: CatalogProduct[]; locale: Locale;
  /** Saves the draft with these products; `refused` hears why it could not. */
  save: (products: CatalogProduct[], refused?: (reason: string) => void) => Promise<boolean>;
  said: (ids: string[], categoryId: string) => Record<Locale, string>;
}) {
  const [category, setCategory] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [added, setAdded] = useState<Added | null>(null);
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [added]);

  async function add(ids: string[]) {
    const into = category!, words = said(ids, into), chosen = new Set(ids);
    setError(""); setAdded(null);
    let why = "";
    if (!await save(putInCategory(products, chosen, into), (reason) => { why = reason; })) return setError(why);
    setCategory(null); setAdded({ categoryId: into, ids: chosen, words });
  }
  async function takeBack(last: Added) {
    setAdded(null);
    // Refused: the screen says why, and the press is offered again.
    if (!await save(takeFromCategory(products, last.ids, last.categoryId))) setAdded(last);
  }

  return {
    category, error, add,
    open: (categoryId: string) => { setError(""); setCategory(categoryId); },
    close: () => setCategory(null),
    forget: () => setAdded(null),
    undo: added && { name: "", said: added.words[locale], onUndo: () => void takeBack(added) },
  };
}
