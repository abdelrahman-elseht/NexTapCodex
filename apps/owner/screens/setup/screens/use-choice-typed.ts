// Owns the prices typed on the "choices" screen and not saved yet. Every letter is kept in this browser as it is typed, so
// closing the page with the box still open loses nothing: it is put into the menu when the screen opens again. Excludes
// what a typed price does (choices.tsx).
import { useCallback, useRef, useState } from "react";
import { clearedAs } from "@/apps/owner/sign-out/device-data";

export function useTypedPrices(businessId: string, pageId: string) {
  // under "nextap.setup.", so signing out clears it
  const key = `nextap.setup.choices.${businessId}.${pageId}`;
  const [typed, setTyped] = useState<Record<string, string>>(() => {
    try { return (JSON.parse(localStorage.getItem(key) ?? "null") as Record<string, string> | null) ?? {}; } catch { return {}; }
  });
  const now = useRef(typed);
  const write = useCallback((change: (all: Record<string, string>) => Record<string, string>) => {
    now.current = change(now.current);
    setTyped(now.current);
    if (clearedAs() === "all") return;
    try { localStorage.setItem(key, JSON.stringify(now.current)); } catch { /* full or blocked: kept for this visit */ }
  }, [key]);
  const type = useCallback((id: string, text: string) => write((all) => ({ ...all, [id]: text })), [write]);
  /** Forgets a box, unless something else was typed in it since `text`. */
  const forget = useCallback((id: string, text: string) => write((all) => {
    if (all[id] !== text) return all;
    const rest = { ...all };
    delete rest[id];
    return rest;
  }), [write]);
  return { typed, now, type, forget };
}
