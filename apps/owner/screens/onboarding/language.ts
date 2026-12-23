// Owns which language the setup wizard opens in: Arabic, unless the owner chose the other one with the language button, and that
// choice is kept in the browser so a reload (or coming back later) opens in the language they chose. Excludes the workspace's own
// language state (workspace.tsx) and the button (top-bar.tsx). Pure over a storage object, so it is tested without a browser.
import type { Locale } from "./types";

export const LANGUAGE_KEY = "nextap.owner.onboarding.language";
type Store = Pick<Storage, "getItem" | "setItem">;

/** The language the wizard opens in: the owner's saved choice, else Arabic. */
export function wizardLanguage(store: Store | null | undefined): Locale {
  try { return store?.getItem(LANGUAGE_KEY) === "en" ? "en" : "ar"; } catch { return "ar"; }
}

/** Keeps the owner's choice for the next load. A browser that refuses storage just opens in Arabic next time. */
export function rememberWizardLanguage(store: Store | null | undefined, locale: Locale): void {
  try { store?.setItem(LANGUAGE_KEY, locale); } catch { /* storage refused */ }
}
