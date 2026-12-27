// Owns what is typed in the number boxes of the "ways" and "bill" screens until it is surely saved: kept in this browser
// at each letter, so a closed browser or a crash loses nothing, and put back on the page if the page came up without it.
// With it go the values the box has had since typing began, so a value changed somewhere else since is never written
// over. Excludes the boxes (orders-box.tsx) and the writing of the values.
import { useCallback, useEffect, useRef, useState } from "react";

export type Typed = { text: string; had: string[] };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const typedKey = (businessId: string, pageId: string) => `nextap.setup.orders:${businessId}:${pageId}`;
const HAD_LIMIT = 40;

function readAll(store: Store | null, key: string): Record<string, Typed> {
  try {
    const saved = JSON.parse(store?.getItem(key) ?? "null") as Record<string, Typed> | null;
    return saved && typeof saved === "object" ? saved : {};
  } catch { return {}; }
}

export function readTyped(store: Store | null, key: string, field: string): Typed | null {
  const entry = readAll(store, key)[field];
  return entry && typeof entry.text === "string" && Array.isArray(entry.had) ? entry : null;
}

export function writeTyped(store: Store | null, key: string, field: string, entry: Typed | null): void {
  const all = readAll(store, key);
  if (entry) all[field] = { text: entry.text, had: entry.had.slice(-HAD_LIMIT) }; else delete all[field];
  try {
    if (Object.keys(all).length) store?.setItem(key, JSON.stringify(all)); else store?.removeItem(key);
  } catch { /* storage refused: the page's own save still covers a good value */ }
}

const browser = (): Store | null => (typeof localStorage === "undefined" ? null : localStorage);

/** One number box over a value of the page. `stored` is the value as the box would show it; `read` gives how a typed
 *  text would be stored, or null when it cannot be; `write` puts a good text on the page. */
export function useTypedNumber({ businessId, pageId, field, stored, read, write }: {
  businessId: string; pageId: string; field: string; stored: string;
  read: (text: string) => string | null; write: (text: string) => void;
}) {
  const key = typedKey(businessId, pageId);
  const [typed, setTyped] = useState<Typed | null>(() => readTyped(browser(), key, field));
  const latest = useRef(typed);
  const keep = useCallback((entry: Typed | null) => { latest.current = entry; writeTyped(browser(), key, field, entry); setTyped(entry); }, [key, field]);
  const calls = useRef({ read, write });
  calls.current = { read, write };

  // The page's value changed, or came up older than what was typed.
  useEffect(() => {
    const entry = latest.current;
    if (!entry) return;
    const wanted = calls.current.read(entry.text);
    if (wanted === stored) return;
    if (!entry.had.includes(stored)) { keep(null); return; }
    if (wanted !== null) calls.current.write(entry.text);
  }, [stored, keep]);

  const type = useCallback((text: string) => {
    const before = latest.current?.had ?? [stored];
    const value = calls.current.read(text);
    keep({ text, had: value === null || before.includes(value) ? before : [...before, value] });
    if (value !== null) calls.current.write(text);
  }, [stored, keep]);

  // Leaving the screen with the value on the page ends the keeping: the page's own saving has it now. A closed or crashed
  // browser never gets here, which is the case the keeping is for.
  const onPage = useRef(stored);
  onPage.current = stored;
  useEffect(() => () => {
    const entry = latest.current;
    if (entry && calls.current.read(entry.text) === onPage.current) writeTyped(browser(), key, field, null);
  }, [key, field]);

  const text = typed?.text ?? stored;
  return { text, type, bad: typed !== null && read(typed.text) === null, forget: useCallback(() => keep(null), [keep]) };
}
