// Owns the confirmed write of what the bot sends without being asked, and its Undo: the permission checked again, the settings (notices.ts), one
// audit row, and when the next report comes. It touches no page, so nothing is published. Excludes what was asked before the yes (notice-settings.ts).
import { weekdayOf } from "../domain/cafe-day";
import { dayIn, hourIn } from "../domain/order-book";
import { reply, type ActionContext } from "./chat";
import { LIVE_CHANGE_UNDO, recordChange } from "./confirmed-change";
import { coveredDay } from "./daily-report";
import { dailyText } from "./daily-report-texts";
import { botMay } from "./links";
import { noticeText as words } from "./notice-texts";
import { defaultNotice, readNotice, saveNotice, usableZone, type NoticeKind, type NoticeSettings } from "./notices";
import { dayMonth } from "./offer-words";
import { botText } from "./texts";

export const NOTICES_CHANGED = "telegram.notices.change";
export interface NoticeChange { kind: NoticeKind; before: NoticeSettings; after: NoticeSettings }

export const noticeNow = async (ctx: ActionContext, kind: NoticeKind): Promise<NoticeSettings> => {
  const saved = await readNotice(ctx.db, ctx.person.businessId, kind);
  return saved ? { enabled: saved.enabled, minute: saved.minute, weekdays: saved.weekdays } : defaultNotice(kind);
};
export const sameNotice = (one: NoticeSettings, other: NoticeSettings) => one.enabled === other.enabled && one.minute === other.minute && one.weekdays === other.weekdays;

/** When the next report comes, on the café's clock, and the day it is about. */
function nextReport(dueAt: string, timeZone: string): string {
  const due = Date.parse(dueAt), date = dayIn(due, timeZone), covers = coveredDay({ dueAt, timeZone, attempts: 0, lastDay: null });
  const name = (day: string) => dailyText.day(weekdayOf(day), dayMonth(day));
  return words.next(hourIn(due, timeZone) * 60 + new Date(due).getUTCMinutes(), name(date), name(covers), covers === date);
}

/** Saves them all; returns the lines that say how it is now. */
async function save(ctx: ActionContext, settings: ReadonlyArray<{ kind: NoticeKind; to: NoticeSettings }>): Promise<string[]> {
  const timeZone = usableZone(await ctx.db.prepare("SELECT timezone FROM business_pages WHERE id=?").bind(ctx.person.pageId).first<string | null>("timezone"));
  const lines: string[] = [], next: string[] = [];
  for (const { kind, to } of settings) {
    const dueAt = await saveNotice(ctx.db, { businessId: ctx.person.businessId, kind, settings: to, timeZone, now: ctx.now });
    lines.push(words.after(kind, to));
    if (dueAt) next.push(nextReport(dueAt, timeZone));
  }
  return [...lines, ...next];
}

export async function saveNotices(ctx: ActionContext, changes: readonly NoticeChange[]): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, "page:edit")) return reply(ctx, botText.notAllowed);
  const lines = await save(ctx, changes.map(({ kind, after }) => ({ kind, to: after })));
  const auditId = await recordChange(ctx, NOTICES_CHANGED, "telegram_notices", ctx.person.businessId, { changes });
  await ctx.telegram.sendMessage(ctx.person.chatId, [words.done, ...lines].join("\n"), [[{ text: botText.buttons.undo, callbackData: `u:${auditId}` }]]);
}

/** Puts them back, all or none: only while each is still as that change left it. */
export async function undoNotices(ctx: ActionContext, row: { id: string; metadata_json: string }): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, "page:edit")) return reply(ctx, botText.notAllowed);
  const { changes } = JSON.parse(row.metadata_json) as { changes: NoticeChange[] };
  for (const { kind, after } of changes) if (!sameNotice(await noticeNow(ctx, kind), after)) return reply(ctx, words.changedSince);
  const lines = await save(ctx, changes.map(({ kind, before }) => ({ kind, to: before })));
  await recordChange(ctx, LIVE_CHANGE_UNDO, "telegram_live_change", row.id, {});
  await reply(ctx, [words.undone, ...lines].join("\n"));
}
