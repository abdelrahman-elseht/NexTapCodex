// Owns the conversation that posts, shows or removes the page's announcement: what the message asks (announcement-read.ts), the guard on the
// owner's words before anything else reads them, asking until when, the other language and a better wording from the text model
// (announcement-words.ts), and the whole announcement before a yes. Excludes the writes and Undo (announcement-write.ts) and the replies
// (announcement-texts.ts). Left to the app: one that starts later.
import { shiftDay } from "../domain/cafe-day";
import { contentPrint } from "../domain/content-print";
import { localDay } from "../domain/loyalty";
import { ANNOUNCEMENT_MAX_LENGTH } from "../domain/schedule-validation";
import { allOf, endOf, endText, PAGE_OWN, readAnnouncements, type Announcement, type Announcements } from "./announcement-page";
import { languageOf, namedBy, readAnnouncement, readUntil, startsAnnouncement, UNTIL_REMOVED } from "./announcement-read";
import { announcementWords as say } from "./announcement-texts";
import { writtenFrom } from "./announcement-words";
import { capabilitiesOf, postAnnouncement, removeAnnouncement } from "./announcement-write";
import { ask, cleared, reply, type ActionContext, type Choice } from "./chat";
import { readHoursPage, type HoursPage } from "./hours-page";
import { hoursText } from "./hours-texts";
import { botMay } from "./links";
import type { AnnouncementDraft, SessionState } from "./session";
import { botText } from "./texts";
import { askGuardOnly, refuse } from "./understanding";

/** How many times the text model is asked to write one announcement better. */
export const MAX_REWRITES = 2;
const ACTS = ["post", "show", "remove"] as const;

const finish = async (ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> => { await reply(ctx, text); return cleared(state); };
// The words are kept once, in the wish: the message itself would fill the session's 8 KB.
const question = async (ctx: ActionContext, state: SessionState, wish: AnnouncementDraft, text: string, choices: Choice[] = [], perRow?: number): Promise<SessionState> =>
  ({ ...(await ask(ctx, { ...state, draft: { intent: "announcement", announcement: wish } }, text, choices, perRow)), awaiting: "announcement" });
const open = async (ctx: ActionContext) => { const page = await readHoursPage(ctx); return { page, today: page?.today ?? localDay(ctx.now, "Africa/Cairo") }; };

/** A whole message about an announcement, with no model. Null for any other message. */
export async function startAnnouncement(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  if (!/[اأإآ]علان|announcement/iu.test(text)) return null;
  const { page, today } = await open(ctx), read = readAnnouncement(text, today);
  if (!read.act) return null;
  // "شيل الإعلان و ..." with words no announcement has is another request too
  if (read.act === "remove" && read.which?.length && page && !namedBy(read.which, allOf(await readAnnouncements(ctx, page)))) return null;
  return step(ctx, state, startsAnnouncement(read), page);
}

/** The next step of a request: one that came from the model or an intent button is read from its words first. */
export async function advanceAnnouncement(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const { page, today } = await open(ctx);
  return step(ctx, state, state.draft?.announcement ?? startsAnnouncement(readAnnouncement(state.draft?.text ?? "", today)), page);
}

/** What a button means, added to the wish. */
export function chooseAnnouncement(wish: AnnouncementDraft = {}, choice: string): AnnouncementDraft {
  const [, field, ...rest] = choice.split(":"), value = rest.join(":");
  if (field === "act") return { ...wish, act: ACTS.find((act) => act === value) };
  if (field === "until") return { ...wish, until: value };
  if (field === "id") return { ...wish, id: value };
  if (field === "better") return { ...wish, rewrite: true };
  if (field === "mine") return { ...wish, text: undefined, polished: undefined };
  return wish;
}

/** A typed answer to the question on screen; null when the message is something else. */
export async function answerAnnouncement(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const wish = state.draft?.announcement ?? {}, next = { ...state, awaiting: undefined, nonce: undefined, choices: undefined };
  if (/^\//.test(text) || wish.act !== "post") return null;
  const { page, today } = await open(ctx);
  if (!wish.words) return step(ctx, next, { ...wish, words: text }, page);
  const until = readUntil(text, today);
  return until ? step(ctx, next, { ...wish, until }, page) : whichEnd(ctx, next, wish, today, say.untilUnread);
}

const whichEnd = (ctx: ActionContext, state: SessionState, wish: AnnouncementDraft, today: string, text: string) => question(ctx, state, wish, text,
  [{ label: say.today, value: `news:until:${today}` }, { label: say.tomorrow, value: `news:until:${shiftDay(today, 1)}` }, { label: say.untilRemoved, value: `news:until:${UNTIL_REMOVED}` }]);

async function allowed(ctx: ActionContext, capabilities: readonly string[]): Promise<boolean> {
  for (const capability of capabilities) if (!await botMay(ctx.db, ctx.person, capability)) return false;
  return true;
}

async function step(ctx: ActionContext, state: SessionState, wish: AnnouncementDraft, page: HoursPage | null): Promise<SessionState> {
  if (!await allowed(ctx, wish.act === "show" || !wish.act ? ["page:edit"] : ["page:publish"])) return finish(ctx, state, botText.notAllowed);
  if (!page) return finish(ctx, state, hoursText.publishFirst);
  if (!wish.act) return question(ctx, state, wish, say.what, ACTS.map((act) => ({ label: say.acts[act], value: `news:act:${act}` })), 1);
  const there = await readAnnouncements(ctx, page);
  if (wish.act === "show") return finish(ctx, state, listText(there, page));
  return wish.act === "remove" ? removing(ctx, state, wish, page, there) : posting(ctx, state, wish, page, there);
}

async function posting(ctx: ActionContext, state: SessionState, wish: AnnouncementDraft, page: HoursPage, there: Announcements): Promise<SessionState> {
  if (!wish.words) return question(ctx, state, wish, say.write);
  if (wish.words.length > ANNOUNCEMENT_MAX_LENGTH) return question(ctx, state, { ...wish, words: undefined }, say.tooLong);
  if (!wish.checked) {
    // The words alone read as off topic ("a match tonight"), so the guard sees what they are for.
    const guard = await askGuardOnly(ctx.models.decision, `نزل إعلان على صفحة الكافيه: ${wish.words}`);
    if (guard.verdict === "refused") { await refuse(ctx, "text", guard.reason); return cleared(state); }
    if (guard.verdict === "unsure") return question(ctx, state, { ...wish, words: undefined }, botText.guardUnsure);
    wish = { ...wish, checked: true };
  }
  if (wish.until && wish.until !== UNTIL_REMOVED && wish.until < page.today) return whichEnd(ctx, state, { ...wish, until: undefined }, page.today, say.untilUnread);
  if (!wish.until) return whichEnd(ctx, state, wish, page.today, say.untilWhen);
  const timed = wish.until !== UNTIL_REMOVED;
  if (!await allowed(ctx, capabilitiesOf(!timed, timed || there.running.length > 0))) return finish(ctx, state, botText.notAllowed);
  const notes: string[] = [];
  if (wish.rewrite) {
    const own = wish.words!, better = (wish.rewrites ?? 0) < MAX_REWRITES ? await writtenFrom(ctx, wish.polished ?? own, languageOf(own), true) : null;
    wish = { ...wish, rewrite: undefined, rewrites: (wish.rewrites ?? 0) + 1, ...(better ? { polished: better, text: undefined } : {}) };
    if (!better) notes.push(say.notBetter);
  }
  const first = languageOf(wish.words!), other = first === "ar" ? "en" : "ar";
  if (!wish.text) {
    const words = wish.polished ?? wish.words!;
    wish = { ...wish, text: { [first]: words, [other]: await writtenFrom(ctx, words, other, false) ?? "" } as Announcement["text"] };
  }
  const text = wish.text!, endsAtUtc = timed ? endOf(wish.until!, page, ctx.now) : null, end = endText(endsAtUtc, page), { running, own, draftDiffers } = there;
  const shown = [say.confirm, ...(text.ar ? [say.ar(text.ar)] : []), ...(text.en ? [say.en(text.en)] : []), ...(text[other] ? [] : [say.missing(other)]), say.ends(end, timed),
    // one with an end covers the page's own until it is over; anything else is taken off
    ...[...running].reverse().map((each) => say.replaces(say.quoted(each.text))), ...(own ? [(timed ? say.covers : say.replaces)(say.quoted(own.text))] : []), ...(!timed && draftDiffers ? [say.draftWaits] : []), say.ask].join("\n");
  const print = contentPrint(shown), confirming = state.awaiting === "confirm" && wish.shown !== undefined;
  if (confirming && print === wish.shown) { await postAnnouncement(ctx, page, there, text, endsAtUtc, say.posted(end)); return cleared(state); }
  const choices = [{ label: botText.buttons.yes, value: "yes" }, ...((wish.rewrites ?? 0) < MAX_REWRITES ? [{ label: say.better, value: "news:better" }] : []), ...(wish.polished ? [{ label: say.mine, value: "news:mine" }] : []), { label: botText.buttons.no, value: "no" }];
  return { ...(await question(ctx, state, { ...wish, shown: print }, [...(confirming ? [say.changedMeanwhile] : notes), shown].join("\n"), choices)), awaiting: "confirm" };
}

async function removing(ctx: ActionContext, state: SessionState, wish: AnnouncementDraft, page: HoursPage, there: Announcements): Promise<SessionState> {
  const all = allOf(there), id = wish.id ?? (all.length === 1 ? all[0]!.id : wish.named && namedBy(wish.named, all)), gone = all.find((each) => each.id === id);
  if (!all.length) return finish(ctx, state, say.none);
  if (!gone) return question(ctx, state, { act: "remove" }, say.which, all.slice(0, 8).map((each) => ({ label: say.label(each.text), value: `news:id:${each.id}` })), 1);
  if (!await allowed(ctx, capabilitiesOf(gone.id === PAGE_OWN, gone.id !== PAGE_OWN))) return finish(ctx, state, botText.notAllowed);
  const [top, next] = all.filter((each) => !there.waiting.includes(each)), then = top === gone ? next : undefined;
  const shown = [say.confirmRemove(say.quoted(gone.text)), ...(then ? [say.thenShows(say.quoted(then.text))] : []), ...(gone.id === PAGE_OWN && there.draftDiffers ? [say.draftWaits] : []), say.askRemove].join("\n");
  const print = contentPrint(shown), confirming = state.awaiting === "confirm" && wish.shown !== undefined;
  if (confirming && print === wish.shown) { await removeAnnouncement(ctx, page, gone); return cleared(state); }
  return { ...(await question(ctx, state, { act: "remove", id: gone.id, shown: print }, confirming ? `${say.changedMeanwhile}\n${shown}` : shown,
    [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }])), awaiting: "confirm" };
}

function listText(there: Announcements, page: HoursPage): string {
  const [top, ...behind] = allOf({ ...there, waiting: [] }), line = (each: Announcement) => say.line(say.quoted(each.text), endText(each.endsAtUtc, page));
  if (!top && !there.waiting.length) return say.none;
  return [...(top ? [say.shown, line(top)] : [say.nothingShown]), ...(behind.length ? [say.behind, ...behind.map(line)] : []),
    ...(there.waiting.length ? [say.waiting, ...there.waiting.map((each) => say.line(say.quoted(each.text), say.from(localDay(new Date(each.startsAtUtc!), page.timeZone), endText(each.endsAtUtc, page))))] : [])].join("\n");
}
