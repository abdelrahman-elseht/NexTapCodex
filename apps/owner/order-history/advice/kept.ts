// What this phone remembers for "Message them": the owner's own words, who not to message and who was written to. Kept on
// the phone only; sharing it between phones would need a new table.
const key = (what: "skip" | "sent" | "message", pageId: string) => `nextap.sales.${what}.${pageId}`;
const read = <T>(name: string, otherwise: T): T => {
  try { return JSON.parse(localStorage.getItem(name) ?? "null") as T ?? otherwise; } catch { return otherwise; }
};
const write = (name: string, value: unknown) => { try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* full or private: kept until the page closes */ } };

export const skippedPhones = (pageId: string): Set<string> => {
  const kept = read<unknown>(key("skip", pageId), []);
  return new Set(Array.isArray(kept) ? kept.filter((phone): phone is string => typeof phone === "string") : []);
};
export const keepSkipped = (pageId: string, phones: ReadonlySet<string>) => write(key("skip", pageId), [...phones]);
/** Phone number to the day a message was opened for it. */
export const sentDays = (pageId: string): Record<string, string> => read<Record<string, string>>(key("sent", pageId), {});
export const keepSent = (pageId: string, sent: Record<string, string>) => write(key("sent", pageId), sent);
export const keptMessage = (pageId: string): string | null => read<string | null>(key("message", pageId), null);
export const keepMessage = (pageId: string, message: string) => write(key("message", pageId), message);
