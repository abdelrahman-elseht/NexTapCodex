// Owns the conversation that shows and changes what the bot sends without being asked: the list with its buttons, the report's hour (asked when
// it could be morning or evening) and days, each alert on or off, and old and new before a yes. Understanding is patterns only (notice-read.ts).
// Excludes the write and Undo (notice-write.ts) and the sending (daily-report.ts).
import { ask, cleared, dropPending, reply, type ActionContext, type Choice } from "./chat";
import { botMay } from "./links";
import { ALERTS, noticeData, readNoticeWish } from "./notice-read";
import { noticeText as words } from "./notice-texts";
import { noticeNow, sameNotice, saveNotices, type NoticeChange } from "./notice-write";
import type { NoticeKind, NoticeSettings } from "./notices";
import { answerWithoutModel, offerReports } from "./report-replies";
import type { NoticeDraft, SessionState } from "./session";
import { botText } from "./texts";

const KINDS: readonly NoticeKind[] = ["daily_report", ...ALERTS];
const COMMON_HOURS = [21 * 60, 23 * 60, 0, 60];

/** A whole message about what the bot sends, with no model. Null for any other message. */
export async function startNotices(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const { wish, strict } = readNoticeWish(text);
  return strict ? step(ctx, state, wish!) : null;
}

/** The next step; one that came from the model or an intent button is read from its words, and the list answers what is not clear. */
export async function advanceNotices(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const draft = state.draft!;
  if (draft.notices) return step(ctx, state, draft.notices);
  const { wish, figures, partly } = readNoticeWish(draft.text ?? "");
  if (!figures) return step(ctx, state, wish && !partly ? wish : { act: "show" });
  return await answerWithoutModel(ctx, cleared(state), draft.text ?? "") ?? (await offerReports(ctx), cleared(state));
}

/** A press in the list. The same one pressed twice asks once. */
export async function pressNotice(ctx: ActionContext, state: SessionState, wish: NoticeDraft): Promise<SessionState> {
  const open = state.draft?.notices;
  if (open?.act === wish.act && open?.on === wish.on && open?.kinds?.join() === wish.kinds?.join() && open?.minute === undefined) return state;
  return step(ctx, await dropPending(ctx, state), wish);
}

/** What a button means, added to the wish. */
export function chooseNotices(wish: NoticeDraft = {}, choice: string): NoticeDraft {
  const [, field, value] = choice.split(":");
  return field === "at" ? { ...wish, act: "change", kinds: ["daily_report"], on: true, minute: Number(value), unsaid: undefined } : { act: "type" };
}

/** A typed hour; null when the message is something else. */
export async function answerNotices(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const open = state.draft?.notices ?? {}, half = /^\W*(?:ال)?(?:(صبح|صباحا|am)|بالليل|بليل|ليل|مساء|pm)\W*$/iu.exec(` ${text.trim()} `);
  if (open.unsaid && open.minute !== undefined && half) return step(ctx, state, chooseNotices(open, `notice:at:${open.minute % 720 + (half[1] ? 0 : 720)}`));
  const { wish, strict } = readNoticeWish(`التقرير الساعة ${text}`);
  return strict && wish?.minute !== undefined ? step(ctx, state, { weekdays: open.weekdays, ...wish }) : null;
}

const withNotices = (state: SessionState, notices: NoticeDraft): SessionState => ({ ...state, draft: { intent: "bot_messages", notices } });
const question = async (ctx: ActionContext, state: SessionState, wish: NoticeDraft, text: string, choices: Choice[]): Promise<SessionState> =>
  ({ ...(await ask(ctx, withNotices(state, wish), text, choices)), awaiting: "notices" });
const hours = (minutes: readonly number[]): Choice[] => minutes.map((minute) => ({ label: words.at(minute), value: `notice:at:${minute}` }));

async function step(ctx: ActionContext, state: SessionState, wish: NoticeDraft): Promise<SessionState> {
  if (!await botMay(ctx.db, ctx.person, "page:edit")) { await reply(ctx, botText.notAllowed); return cleared(state); }
  if (wish.act === "hour") return question(ctx, state, wish, words.whichHour, [...hours(COMMON_HOURS), { label: words.otherHour, value: "notice:type" }]);
  if (wish.act === "type") return question(ctx, state, wish, words.typeHour, []);
  if (wish.act !== "change" || !wish.kinds?.length) return showList(ctx, state);
  if (wish.minute !== undefined && wish.unsaid) {
    const past = wish.minute % 60;
    return question(ctx, state, wish, words.morningOrNight(`${Math.floor(wish.minute / 60) % 12 || 12}${past ? `:${String(past).padStart(2, "0")}` : ""}`), hours([wish.minute, wish.minute + 720]));
  }
  return confirm(ctx, state, wish);
}

async function showList(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const now = await Promise.all(KINDS.map(async (kind) => ({ kind, settings: await noticeNow(ctx, kind) })));
  const buttons = now.map(({ kind, settings: { enabled } }) => [{ text: words.turn(kind, !enabled), callbackData: noticeData({ kinds: [kind], on: !enabled }) }]);
  buttons[0]!.push({ text: words.changeHour, callbackData: noticeData({ act: "hour" }) });
  await ctx.telegram.sendMessage(ctx.person.chatId, [words.listTitle, ...now.map(({ kind, settings }) => words.entry(kind, settings)), words.listHint].join("\n"), buttons);
  return cleared(state);
}

/** What the wish makes of one kind's settings; with no day left the report is off and its days stay for later. */
function changed(before: NoticeSettings, wish: NoticeDraft): NoticeSettings {
  if (wish.without !== undefined) { const weekdays = before.weekdays & ~wish.without; return weekdays ? { ...before, weekdays } : { ...before, enabled: false }; }
  return { enabled: wish.on ?? before.enabled, minute: wish.minute ?? before.minute, weekdays: wish.weekdays ?? before.weekdays };
}

async function confirm(ctx: ActionContext, state: SessionState, wish: NoticeDraft): Promise<SessionState> {
  const all: NoticeChange[] = await Promise.all(wish.kinds!.map(async (kind) => { const before = await noticeNow(ctx, kind); return { kind, before, after: changed(before, wish) }; }));
  const changes = all.filter(({ before, after }) => !sameNotice(before, after));
  if (!changes.length) { await reply(ctx, [words.already, ...all.map(({ kind, after }) => words.after(kind, after))].join("\n")); return cleared(state); }
  const shown = [words.title, ...changes.map(({ kind, before, after }) => words.change(kind, before, after)), words.sure].join("\n"), confirming = state.awaiting === "confirm";
  if (confirming && wish.shown === shown) { await saveNotices(ctx, changes); return cleared(state); }
  return { ...(await ask(ctx, withNotices(state, { ...wish, shown }), confirming ? `${words.meanwhile}\n${shown}` : shown,
    [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }])), awaiting: "confirm" };
}
