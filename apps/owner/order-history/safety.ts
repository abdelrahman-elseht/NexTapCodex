// Owns what keeps this phone's order history from being lost: asking the browser to keep its storage, the iPhone
// Safari-tab check, the last-download date and the once-a-day download reminder (both in localStorage, on this phone),
// and saving a CSV by share or download. Nothing here talks to a server.

export type KeepAnswer = "kept" | "not_kept" | "unsupported";
type StorageLike = { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> };

/** Asks the browser not to remove this site's storage when the phone runs low on space. Never throws. */
export async function keepOnPhone(storage: StorageLike | undefined = globalThis.navigator?.storage): Promise<KeepAnswer> {
  if (!storage?.persist) return "unsupported";
  try {
    if (await storage.persisted?.()) return "kept";
    return (await storage.persist()) ? "kept" : "not_kept";
  } catch {
    return "unsupported";
  }
}

/** True on an iPhone or iPad when the app is open in a Safari tab: its storage is not the Home Screen app's, so the
 * orders the pager saved are not here. Android keeps one storage for the tab and the installed app. */
export function inIphoneSafariTab(nav: Navigator & { standalone?: boolean } = navigator, standalone = matchMedia("(display-mode: standalone)").matches): boolean {
  const iphone = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  return iphone && !standalone && nav.standalone !== true;
}

const exportedKey = (pageId: string) => `nextap-orders-exported:${pageId}`;
const remindedKey = (pageId: string) => `nextap-orders-reminded:${pageId}`;
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode: nothing to keep */ } };

/** When this page's orders were last downloaded or shared on this phone (ms), or null. */
export function lastExportAt(pageId: string): number | null {
  const value = Number(read(exportedKey(pageId)));
  return Number.isFinite(value) && value > 0 ? value : null;
}
export function markExported(pageId: string, at = Date.now()): void { write(exportedKey(pageId), String(at)); }

/** The phone's own calendar day, so "once a day" follows the owner's day. */
export function localDay(at = Date.now()): string {
  const date = new Date(at);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}
export function remindedToday(pageId: string, now = Date.now()): boolean { return read(remindedKey(pageId)) === localDay(now); }
export function dismissReminder(pageId: string, now = Date.now()): void { write(remindedKey(pageId), localDay(now)); }

/** The reminder shows once a day while orders wait that were never downloaded, and not on a day the owner already
 * downloaded (orders from later that day are in the next day's reminder). */
export function reminderDue(waiting: number, lastExport: number | null, dismissedToday: boolean, now = Date.now()): boolean {
  if (waiting <= 0 || dismissedToday) return false;
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  return lastExport === null || lastExport < startOfToday.getTime();
}

/** Shares the CSV where the phone can share files (iPhone: Save to Files, WhatsApp, Mail), otherwise downloads it.
 * True once it was handed over; false when the owner closed the share sheet. */
export async function saveCsv(file: File, preferShare: boolean): Promise<boolean> {
  if (preferShare && canShareFiles()) {
    try { await navigator.share({ files: [file] }); return true; } catch { return false; }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  try { return navigator.canShare({ files: [new File([""], "x.csv", { type: "text/csv" })] }); } catch { return false; }
}

/** The phone's touch devices and iPhones get Share first; a computer downloads. */
export const prefersShare = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
