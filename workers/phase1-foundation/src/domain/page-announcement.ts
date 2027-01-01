// Owns the page's own announcement (the owner app's "Until I remove it" news, stored in the profile's `update` and its `i18n`) for someone who
// does not send the whole page (the bot): reading its words, writing them in the draft and the live content together (page-contents.ts), and
// putting both back exactly. Excludes announcements with an end (schedules.ts), permission and publishing (the caller's).
import type { D1Database } from "@cloudflare/workers-types";
import { contentPrint } from "./content-print";
import { DomainError } from "./errors";
import { readContents, writeContents, type PageActor, type PageContent, type PageContents } from "./page-contents";
import { otherLanguage, type PageLanguage } from "./profile-translations";

/** "" is no words in that language. */
export type AnnouncementWords = Record<PageLanguage, string>;
type Update = { label: string; age: string; message: string; i18n?: Partial<Record<PageLanguage, Record<string, string>>> };
/** One side before the change, and a print of how the change left it. */
type Side = { print: string; update: Update | null };
/** `live` "draft": both sides were the same. */
export type AnnouncementUndo = { draft: Side; live?: Side | "draft" };
/** An audit row holds 4 KB, its other fields included. */
const MAX_UNDO = 3_700;

const parse = (json: string) => JSON.parse(json) as PageContent;
const updateOf = (content: PageContent) => (content.update ?? null) as Update | null;
const ownLanguage = (content: PageContent): PageLanguage => content.language === "ar" ? "ar" : "en";

export function pageAnnouncement(contentJson: string): AnnouncementWords {
  const content = parse(contentJson), own = ownLanguage(content), other = otherLanguage(own), update = updateOf(content);
  return { [own]: update?.message?.trim() ?? "", [other]: update?.i18n?.[other]?.message?.trim() ?? "" } as AnnouncementWords;
}

/** With words in one language only, they are the page's own text, which both pages show; old words never stay beside new ones. */
function withWords(content: PageContent, words: AnnouncementWords): PageContent {
  const own = ownLanguage(content), other = otherLanguage(own), { i18n, ...update } = updateOf(content) ?? { label: "", age: "", message: "" };
  const texts = Object.fromEntries(Object.entries(i18n?.[other] ?? {}).filter(([field]) => field !== "message"));
  if (words[own] && words[other]) texts.message = words[other];
  const kept = { ...i18n, [other]: texts };
  if (!Object.keys(texts).length) delete kept[other];
  return { ...content, update: { ...update, message: words[own] || words[other], ...(Object.keys(kept).length ? { i18n: kept } : {}) } };
}

/** `contents` is what the confirmation was made from, so a save since then refuses it. */
export async function changePageAnnouncement(db: D1Database, input: PageActor, contents: PageContents, words: AnnouncementWords): Promise<AnnouncementUndo> {
  const draft = parse(contents.draft), live = contents.live === null ? null : parse(contents.live);
  const nextDraft = withWords(draft, words), nextLive = live && withWords(live, words);
  const side = (before: PageContent, after: PageContent): Side => ({ print: contentPrint(updateOf(after)), update: updateOf(before) });
  const draftSide = side(draft, nextDraft), liveSide = live && nextLive ? side(live, nextLive) : null;
  const undo: AnnouncementUndo = { draft: draftSide, ...(liveSide ? { live: JSON.stringify(liveSide) === JSON.stringify(draftSide) ? "draft" as const : liveSide } : {}) };
  // before anything is written: a change with no way back is the app's
  if (new TextEncoder().encode(JSON.stringify(undo)).byteLength > MAX_UNDO) throw new DomainError("announcement_undo_too_long", 422);
  await writeContents(db, input, contents, { draft: nextDraft, live: nextLive });
  return undo;
}

/** Puts both copies back, while both still have the words that change left. */
export async function undoPageAnnouncement(db: D1Database, input: PageActor, undo: AnnouncementUndo): Promise<void> {
  const contents = await readContents(db, input);
  const back = (json: string, side: Side) => {
    const content = parse(json);
    if (contentPrint(updateOf(content)) !== side.print) throw new DomainError("announcement_changed", 409);
    if (side.update) return { ...content, update: side.update };
    delete content.update;
    return content;
  };
  if ((contents.live === null) !== (undo.live === undefined)) throw new DomainError("announcement_changed", 409);
  await writeContents(db, input, contents, { draft: back(contents.draft, undo.draft),
    live: undo.live && contents.live !== null ? back(contents.live, undo.live === "draft" ? undo.draft : undo.live) : null });
}
