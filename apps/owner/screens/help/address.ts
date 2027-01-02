// Where an old address goes now (spec section 6): #<topic id>, #cashier, #owner, and what page headers linked to before
// (?for=<topic id>, which opens that topic's screen). Null when the address is already a current one.
import type { HelpDoc } from "../../help/types";

export function oldAddress(hash: string, forTopic: string | null, seen: readonly HelpDoc[], all: readonly HelpDoc[]): string | null {
  if (forTopic !== null) {
    const screen = all.find((doc) => doc.id === forTopic)?.screen;
    return screen ? `?screen=${screen}` : "";
  }
  const id = hash.replace(/^#/, "");
  if (!id || id.startsWith("lesson=")) return null;
  if (id === "cashier") return "?screen=orders";
  if (id === "owner") return "?all=jobs";
  return seen.some((doc) => doc.id === id) ? `/${id}` : "";
}
