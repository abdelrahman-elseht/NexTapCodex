// Owns the message that says orders are still stopped and what ends tomorrow: one a day for a café, both in one when both have
// something to say, and only by day. Each is read again when it is due, claimed before it is sent, and tried again only after
// a clear refusal or an unread page. No model. Excludes due times and claims (notices.ts) and the run (notice-run.ts).
import type { Env } from "../env";
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import { dayIn, hourIn } from "../domain/order-book";
import { ORDER_STOP_TYPES, readOrderStops, type OrderStopType } from "../domain/order-stops";
import { alertText as words } from "./alert-texts";
import { endingTomorrow, type Ending } from "./ending-soon";
import { extendButton } from "./extend";
import { openOrdersData } from "./hours";
import { minuteNow } from "./hours-page";
import { hoursText } from "./hours-texts";
import { inTime, noticePerson } from "./notice-send";
import { ALERT_FROM_HOUR, ALERT_UNTIL_HOUR, claimAll, nextEnding, nextMorning, readAlerts, retryNotice, STOPPED_AFTER_MS, type AlertRow, type DueNotice } from "./notices";
import { dayMonth } from "./offer-words";
import { TelegramRefusedError, type TelegramButton, type TelegramClient } from "./telegram-api";

const NAMED = 5;
/** What the message is made of. `open`: what its button turns on again. */
interface Stopped { text: string; open: OrderStopType | "all" }
interface Parts { stopped: Stopped | null; ending: Ending[] }

const dayName = (day: string) => words.day(weekdayOf(day), dayMonth(day));

/** The orders stopped with no end for 3 hours or more, or when to look again (`later`, null when nothing is stopped). */
async function stillStopped(env: Env, notice: DueNotice, pageId: string, now: Date): Promise<{ stopped: Stopped | null; later: string | null }> {
  const { stops, orderTypes, booking } = await readOrderStops(env.DB, notice.businessId, pageId, now), { timeZone } = notice;
  const endless = ORDER_STOP_TYPES.flatMap((type) => stops[type]?.until === null ? [{ type, from: stops[type]!.from }] : []);
  const long = endless.filter(({ type, from }) => orderTypes.includes(type) && from + STOPPED_AFTER_MS <= now.getTime());
  if (!long.length) {
    const first = Math.min(...endless.map(({ from }) => from + STOPPED_AFTER_MS).filter((at) => at > now.getTime()));
    return { stopped: null, later: Number.isFinite(first) ? new Date(first).toISOString() : endless.length ? nextMorning(timeZone, now) : null };
  }
  const today = dayIn(now.getTime(), timeZone), since = (from: number) => {
    const day = dayIn(from, timeZone);
    return words.since(day === today ? words.today : day === shiftDay(today, -1) ? words.yesterday : dayName(day), minuteNow(new Date(from), timeZone));
  };
  const all = long.length === orderTypes.length, times = [...new Set(long.map(({ from }) => from))];
  const text = times.map((from) => {
    const names = all && times.length === 1 ? hoursText.typeName("all") : long.filter((one) => one.from === from).map(({ type }) => hoursText.typeName(type, booking)).join(words.and);
    return words.stopped(names, since(from));
  }).join("\n");
  return { stopped: { text, open: long.length === 1 && !all ? long[0]!.type : "all" }, later: null };
}

function alertMessage({ stopped, ending }: Parts, tomorrow: string): string {
  const lines = ending.length ? [words.ending(dayName(tomorrow)), ...ending.slice(0, NAMED).map(({ line }) => line), ...(ending.length > NAMED ? [words.more(ending.length - NAMED)] : [])] : [];
  return [stopped?.text, lines.join("\n")].filter(Boolean).join("\n\n");
}

/** Every button of this message is made here. */
function alertButtons({ stopped, ending }: Parts): TelegramButton[][] {
  return [...(stopped ? [[{ text: words.open, callbackData: openOrdersData(stopped.open) }]] : []), ...ending.slice(0, NAMED).map(({ kind, id, to, name }) => [extendButton(kind, id, to, name)])];
}

const failed = (reason: string, businessId: string) => console.error(JSON.stringify({ code: "alert_not_sent", reason, businessId }));

/** One café's due alerts; `notice` is either of them. True when a message was sent. */
export async function tellAlerts(env: Env, notice: DueNotice, now: Date, telegram: TelegramClient): Promise<boolean> {
  const { businessId, pageId, userId, timeZone } = notice, at = now.toISOString(), today = dayIn(now.getTime(), timeZone), hour = hourIn(now.getTime(), timeZone);
  const rows = (await readAlerts(env.DB, businessId)).filter((row): row is AlertRow & { dueAt: string } => row.dueAt !== null);
  const due = rows.filter((row) => row.dueAt <= at);
  const next = (kind: AlertRow["kind"]) => userId === null ? null : kind === "offer_ending" ? nextEnding(timeZone, now) : nextMorning(timeZone, now);
  const claim = (row: AlertRow & { dueAt: string }, day: string | null, to = next(row.kind)) => ({ kind: row.kind, dueAt: row.dueAt, next: to, day });
  const moveOn = () => claimAll(env.DB, businessId, due.map((row) => claim(row, null)), now);
  if (!due.length) return false;
  // nobody linked, night, or the day's one message was sent (attempts: it was refused and is tried again)
  if (userId === null || pageId === null || hour < ALERT_FROM_HOUR || hour >= ALERT_UNTIL_HOUR || rows.some((row) => row.lastDay === today && !row.attempts)) { await moveOn(); return false; }

  const stops = due.find((row) => row.kind === "orders_stopped"), offers = rows.find((row) => row.kind === "offer_ending" && dayIn(Date.parse(row.dueAt), timeZone) <= today);
  const parts: Parts = { stopped: null, ending: [] };
  let later: string | null = null, person: Awaited<ReturnType<typeof noticePerson>> = null;
  try {
    if (stops) ({ stopped: parts.stopped, later } = await stillStopped(env, notice, pageId, now));
    // a message about stopped orders is the day's only one, so it takes this evening's offers along; a look a day late waits for the evening
    if (offers && (parts.stopped || (due.includes(offers) && dayIn(Date.parse(offers.dueAt), timeZone) === today))) parts.ending = await endingTomorrow(env.DB, pageId, timeZone, now);
    if (parts.stopped || parts.ending.length) {
      person = await noticePerson(env.DB, userId, businessId);
      if (person?.pageId !== pageId) { await moveOn(); return false; }
    }
  } catch {
    failed("not_read", businessId);
    const mine = await moveOn();
    for (const [index, row] of due.entries()) if (mine[index]) await retryNotice(env.DB, row, next(row.kind), now);
    return false;
  }

  const claimed = [...(stops ? [{ row: stops, says: parts.stopped !== null }] : []), ...(offers && (due.includes(offers) || parts.ending.length) ? [{ row: offers, says: parts.ending.length > 0 }] : [])];
  const mine = await claimAll(env.DB, businessId, claimed.map(({ row, says }) => claim(row, says ? today : null, row === stops && !says ? later : undefined)), now);
  const told = claimed.filter(({ says }, index) => says && mine[index]).map(({ row }) => row);
  if (!told.length || !person) return false;
  // what another run has, or what was changed this moment, is left out
  const message: Parts = { stopped: told.some((row) => row === stops) ? parts.stopped : null, ending: told.some((row) => row === offers) ? parts.ending : [] };
  try { await inTime(telegram.sendMessage(person.chatId, alertMessage(message, shiftDay(today, 1)), alertButtons(message))); } catch (error) {
    // only a clear no is tried again: after anything else it may have arrived
    const refused = error instanceof TelegramRefusedError;
    failed(refused ? "refused" : "unknown", businessId);
    if (refused) for (const row of told) await retryNotice(env.DB, row, next(row.kind), now);
    return false;
  }
  return true;
}
