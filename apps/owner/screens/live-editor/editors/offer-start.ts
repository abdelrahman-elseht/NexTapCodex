// Owns what Sales "What to do" asks an offer form to start filled with, and how it travels in the page editor's address
// (`#offers=...`). Excludes the forms (offers-editor.tsx, order-deals-editor.tsx). Nothing here saves or publishes.

/** `combo`: a bundle of these items. `day`: a checkout discount on one week day (0 Sunday) between two hours (0 to 24).
 * `deal`: a checkout offer there is already, opened to change or switch off. */
export type OfferStart =
  | { kind: "combo"; items: Array<{ id?: string; name: string }> }
  | { kind: "day"; weekday: number; from: number; to: number }
  | { kind: "deal"; id: string };

export function offerHash(start: OfferStart | null): string {
  if (!start) return "#offers";
  const value = start.kind === "day" ? `day:${start.weekday}:${start.from}:${start.to}` : start.kind === "deal" ? `deal:${encodeURIComponent(start.id)}`
    : `combo:${start.items.map((item) => `${encodeURIComponent(item.id ?? "")}/${encodeURIComponent(item.name)}`).join(",")}`;
  return `#offers=${value}`;
}

/** Null when the address does not ask for offers; `start` is null for the plain window or for anything unreadable. */
export function readOfferHash(hash: string): { start: OfferStart | null } | null {
  if (hash !== "#offers" && !hash.startsWith("#offers=")) return null;
  const [kind, ...rest] = hash.slice("#offers=".length).split(":");
  try {
    if (kind === "day") {
      const [weekday = NaN, from = NaN, to = NaN] = rest.map(Number);
      const whole = (value: number, max: number) => Number.isInteger(value) && value >= 0 && value <= max;
      return { start: whole(weekday, 6) && whole(from, 23) && whole(to, 24) && from !== to ? { kind, weekday, from, to } : null };
    }
    if (kind === "deal") {
      const id = decodeURIComponent(rest.join(":"));
      return { start: id ? { kind, id } : null };
    }
    if (kind === "combo") {
      const items = rest.join(":").split(",").map((part) => {
        const [id = "", name = ""] = part.split("/").map(decodeURIComponent);
        return { ...(id ? { id } : {}), name };
      }).filter((item) => item.id || item.name);
      return { start: items.length ? { kind, items } : null };
    }
  } catch {
    return { start: null };
  }
  return { start: null };
}
