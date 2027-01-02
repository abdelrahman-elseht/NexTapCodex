// Owns what the report page takes from Telegram: who opened it, the phone's language, and opening a link in the browser.
// Everything has an answer without Telegram too (its script did not load, or the page is open in a browser).
import type { Locale } from "../order-history/sales-copy";

type WebApp = { initData?: string; initDataUnsafe?: { user?: { language_code?: string } }; ready?: () => void; expand?: () => void;
  openLink?: (url: string) => void; setHeaderColor?: (color: string) => void; setBackgroundColor?: (color: string) => void };

export const telegram = (): WebApp | undefined => (window as { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp;

/** The signed text that says who opened the page; empty outside Telegram. */
export const launchData = (): string => telegram()?.initData ?? "";

/** The address says it (the bot writes in the owner's language), then the phone; Arabic when neither does. */
export function firstLocale(): Locale {
  const asked = new URLSearchParams(window.location.search).get("lang") ?? telegram()?.initDataUnsafe?.user?.language_code ?? "ar";
  return asked.toLowerCase().startsWith("ar") ? "ar" : "en";
}

/** Opens a page of the owner app in the phone's browser, where the owner is signed in. */
export function openOwnerApp(path: string) {
  const url = new URL(path, window.location.origin).href, app = telegram();
  if (app?.openLink) app.openLink(url); else window.open(url, "_blank", "noopener");
}
