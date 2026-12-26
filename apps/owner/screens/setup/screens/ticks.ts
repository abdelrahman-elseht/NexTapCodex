// Remembers, on this phone, the suggestions the owner unticked on a setup screen, so a suggestion that comes ticked by
// itself stays off when they come back. Only a convenience: what is on the page is the draft's. Excludes the screens.
import { useCallback, useState } from "react";

const key = (pageId: string, screen: string) => `nextap.setup.off.${pageId}.${screen}`;

function read(name: string): string[] {
  try {
    const value: unknown = JSON.parse(globalThis.localStorage?.getItem(name) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch { return []; }
}

export function useUnticked(pageId: string, screen: "services" | "questions") {
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set(read(key(pageId, screen))));
  const mark = useCallback((id: string, unticked: boolean) => setOff((current) => {
    if (current.has(id) === unticked) return current;
    const next = new Set(current);
    if (unticked) next.add(id); else next.delete(id);
    try { globalThis.localStorage?.setItem(key(pageId, screen), JSON.stringify([...next])); } catch { /* a full or private store only loses the memory */ }
    return next;
  }), [pageId, screen]);
  return { off, mark };
}
