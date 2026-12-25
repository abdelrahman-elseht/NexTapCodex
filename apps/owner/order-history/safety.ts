// Owns what keeps this phone's order history from being lost: asking the browser to keep its storage, which device
// and browser the app is open in, the last-download date and the once-a-day download reminder (both in localStorage, on this phone),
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

export type Device = "iphone" | "android" | "computer";
export type WhereOpen = { device: Device; installed: boolean; browser: string };

/** Which kind of device and browser the owner app runs in, and whether it was opened as the installed app. Storage,
 * and how it is lost, differ: an iPhone's Home Screen app keeps its own storage apart from any browser tab; on Android
 * the installed app and that browser's tab share one; on a computer each browser and profile has its own. */
export function whereOpen(nav: Navigator & { standalone?: boolean } = navigator, standalone = matchMedia("(display-mode: standalone)").matches): WhereOpen {
  const ua = nav.userAgent;
  const installed = standalone || nav.standalone === true;
  if (/iPhone|iPad|iPod/.test(ua) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1)) {
    const browser = /CriOS/.test(ua) ? "Chrome" : /FxiOS/.test(ua) ? "Firefox" : /EdgiOS/.test(ua) ? "Edge" : "Safari";
    return { device: "iphone", installed, browser };
  }
  if (/Android/.test(ua)) {
    const browser = /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox/.test(ua) ? "Firefox" : /EdgA/.test(ua) ? "Edge" : /OPR/.test(ua) ? "Opera" : "Chrome";
    return { device: "android", installed, browser };
  }
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox/.test(ua) ? "Firefox" : /OPR/.test(ua) ? "Opera" : /Chrome|Chromium/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "this browser";
  return { device: "computer", installed, browser };
}

/** Where the owner app is, or null when the page can't tell (it then shows the general note). */
export function whereOpenSafe(): WhereOpen | null { try { return whereOpen(); } catch { return null; } }

const zoneKey = (pageId: string) => `nextap-cafe-zone:${pageId}`;
/** The café's time zone as this phone last read it (server.ts keeps it), so order times show café time even when nothing can
 * be asked; undefined before the first read, and the phone's own clock is used then. */
export const cafeZone = (pageId: string): string | undefined => read(zoneKey(pageId)) ?? undefined;
export const keepCafeZone = (pageId: string, timeZone: string): void => write(zoneKey(pageId), timeZone);

let shown = "";
/** The page the screen is about: its order and card times are on that café's clock. */
export const showCafe = (pageId: string): void => { shown = pageId; };
export const shownZone = (): string | undefined => shown ? cafeZone(shown) : undefined;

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
