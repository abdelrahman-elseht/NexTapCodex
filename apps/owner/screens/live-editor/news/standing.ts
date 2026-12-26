// The page's own news ("Until I remove it") in each language, and the note this phone keeps while a change to it waits to
// be published: publishing it replaces a news with an end that is on show (use-replace-old-news.ts). Excludes the screen.
import type { PageLanguage } from "@/workers/phase1-foundation/src/domain/profile-translations";
import type { ProfileModel } from "../profile-model";
import { languagesShown } from "../translations/language-view";
import { translatedText, withTranslation, type TranslatableField } from "../translations/translation-fields";

export type Words = Partial<Record<PageLanguage, string>>;

const MESSAGE: TranslatableField = { id: "message", spot: ["update"], field: "message", label: ["message", "message"] };

export function standingIn(model: ProfileModel, language: PageLanguage): string {
  return language === model.language ? model.update?.message ?? "" : translatedText(model, MESSAGE, language);
}

/** Writes the page's own news in one language; the stored label and age stay as they are. */
export function withStanding(model: ProfileModel, language: PageLanguage, message: string): ProfileModel {
  if (standingIn(model, language) === message) return model;
  const update = model.update ?? { label: "", age: "", message: "" };
  return language === model.language ? { ...model, update: { ...update, message } } : withTranslation({ ...model, update }, MESSAGE, language, message);
}

type Change = { words: Words; at: string };

const key = (pageId: string) => `nextap.owner.newsChange.${pageId}`;
/** Private mode has no storage: the note then lasts as long as the app is open. */
const memory = new Map<string, Change>();

function read(pageId: string): Change | null {
  try {
    const value = JSON.parse(localStorage.getItem(key(pageId)) ?? "null") as Change | null;
    if (value && typeof value.at === "string" && value.words) return value;
  } catch { /* no storage, or not ours */ }
  return memory.get(pageId) ?? null;
}

/** Call with the page as it is just before its news changes. */
export function noteNewsChange(pageId: string, model: ProfileModel): void {
  const words = read(pageId)?.words ?? Object.fromEntries(languagesShown(model).map((language) => [language, standingIn(model, language)]));
  const change = { words, at: new Date().toISOString() };
  memory.set(pageId, change);
  try { localStorage.setItem(key(pageId), JSON.stringify(change)); } catch { /* kept in memory */ }
}

export function forgetNewsChange(pageId: string): void {
  memory.delete(pageId);
  try { localStorage.removeItem(key(pageId)); } catch { /* nothing stored */ }
}

/** When the page's news is no longer what it was before the noted change: the time of the change. Else null. */
export function newsChangedAt(pageId: string, model: ProfileModel): string | null {
  const change = read(pageId);
  const differs = change && languagesShown(model).some((language) => standingIn(model, language).trim() !== (change.words[language] ?? "").trim());
  return differs ? change.at : null;
}
