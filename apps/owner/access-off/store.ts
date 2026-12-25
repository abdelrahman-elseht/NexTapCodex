// Owns knowing that a helper's access to a page was turned off: the pages this phone has seen them hold as a helper,
// against the latest list discovery answered with. Both come from requests the app makes anyway (api.ts). An owner's own
// pages are never counted. Sign out forgets them (sign-out/device-data.ts).
import { useSyncExternalStore } from "react";

export const HELPER_PAGES_KEY = "nextap.owner.helperPages";

type Listed = { businessId?: unknown; name?: unknown; membershipKind?: unknown; pages?: unknown };
type Saved = { email: string; pages: string[] };

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
let version = 0;
const changed = () => { version += 1; listeners.forEach((listener) => listener()); };

let email: string | null = null;
/** The pages in the latest list; null until one arrived. */
let listed: Set<string> | null = null;
/** Pages listed since the app opened, with their business's name. */
const names = new Map<string, string>();
/** Pages where a save was refused after the access went. */
const refused = new Set<string>();

const keyOf = (businessId: string, pageId: string) => `${businessId}/${pageId}`;

function saved(): Saved | null {
  try {
    const value = JSON.parse(localStorage.getItem(HELPER_PAGES_KEY) ?? "null") as Saved | null;
    return value && typeof value.email === "string" && Array.isArray(value.pages) ? value : null;
  } catch { return null; }
}

/** Call with every discovery answer. */
export function noteAccessList(who: unknown, businesses: unknown): void {
  if (typeof who !== "string" || !who || !Array.isArray(businesses)) return;
  email = who;
  const now = new Set<string>(), helper: string[] = [];
  for (const business of businesses as Listed[]) {
    for (const page of Array.isArray(business.pages) ? business.pages as Array<{ pageId?: unknown }> : []) {
      const key = keyOf(String(business.businessId), String(page.pageId));
      now.add(key);
      refused.delete(key);
      if (typeof business.name === "string") names.set(key, business.name);
      if (business.membershipKind === "staff") helper.push(key);
    }
  }
  listed = now;
  const before = saved();
  const pages = [...new Set([...(before?.email === who ? before.pages : []), ...helper])];
  try {
    if (pages.length) localStorage.setItem(HELPER_PAGES_KEY, JSON.stringify({ email: who, pages }));
  } catch { /* private mode: known until the app is closed only through `names` */ }
  changed();
}

/** The latest list no longer holds a page this person had as a helper. */
export function isAccessOff(businessId: string | undefined, pageId: string | undefined): boolean {
  if (!businessId || !pageId || !listed) return false;
  const key = keyOf(businessId, pageId);
  const before = saved();
  return !listed.has(key) && before?.email === email && before.pages.includes(key);
}

/** For the first screen, when the list is empty: this person was someone's helper on this phone. */
export const wasHelper = (who: string | null): boolean => Boolean(who && saved()?.email === who);

export function noteRefusedSave(businessId: string, pageId: string): void {
  refused.add(keyOf(businessId, pageId));
  changed();
}

export function useAccessOff(businessId: string, pageId: string) {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const key = keyOf(businessId, pageId);
  return {
    off: isAccessOff(businessId, pageId),
    /** The business's name, when this page was listed since the app opened: the access went while it was in use. */
    name: names.get(key) ?? null,
    refused: refused.has(key),
    /** There is another page to go to. */
    others: Boolean(listed?.size),
  };
}
