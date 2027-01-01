// Owns changing the opening hours without the client sending the page (the bot): some week days' hours, or one date's, in the same fields the
// owner app's hours screen saves (openingWeek with its text rows, and openingExceptions), in the draft and the live content together
// (page-contents.ts). Also what puts such a change back exactly. Hours are read by profile-ui/site/opening-schedule.ts alone. Excludes stopping
// orders (order-stops.ts), timed schedules (schedules.ts), permission and publishing (the caller's).
//
// Map: partsOf, hoursOn, withWeek, withDate, changeHours, undoHoursChange.
import type { D1Database } from "@cloudflare/workers-types";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { dayName } from "../profile-ui/site/opening-hours-groups";
import { CLOSED_ROW, MAX_SPECIAL_DATES, openingParts } from "../profile-ui/site/opening-schedule";
import { weekdayOf } from "./cafe-day";
import { contentPrint } from "./content-print";
import { DomainError } from "./errors";
import { readContents, writeContents, type PageActor, type PageContents } from "./page-contents";
import { validateWeeklyHours } from "./schedule-validation";

const DAY = 1440, WEEK = [1, 2, 3, 4, 5, 6, 0];
/** A day's opening times in minutes, an end at or before its start after midnight; none is closed, [0, 1440] is all day. */
export type DayHours = Array<[number, number]>;
export type Hours = Pick<BusinessProfileViewModel, "openingHours" | "openingWeek" | "openingExceptions">;
type Special = NonNullable<Hours["openingExceptions"]>[number];
type Interval = NonNullable<Hours["openingWeek"]>["intervals"][number];
/** `hours` null: that date is as its week day again. */
export type HoursChange = { kind: "week"; days: Array<{ weekday: number; hours: DayHours }> } | { kind: "date"; date: string; hours: DayHours | null };
type Page = { language: string; timeZone: string };

/** What the hours of one content say. `week` null: written in a way no screen or phone can work out. */
export const partsOf = (content: Partial<Hours>, now?: Date) => openingParts({ ...content, openingHours: content.openingHours ?? [] } as BusinessProfileViewModel, now);
/** No hours were ever set. */
export const neverSet = (content: Partial<Hours>): boolean => !content.openingWeek && !content.openingHours?.length;

/** The hours of a week day, or of a date with its special date. Null when the week cannot be read. */
export function hoursOn(content: Partial<Hours>, on: number | string, now?: Date): DayHours | null {
  const { week, x } = partsOf(content, now), special = typeof on === "string" ? x.find(([from, to]) => from <= on && on <= to) : undefined;
  if (special) return special[2];
  if (!week) return neverSet(content) ? [] : null;
  const weekday = typeof on === "string" ? weekdayOf(on) : on;
  return week.filter((row) => row[0] === weekday).map(([, start, end]): [number, number] => [start, end]).sort((a, b) => a[0] - b[0]);
}

const clock = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const rowText = (hours: DayHours, language: "en" | "ar") => hours.map(([start, end]) => `${clock(start)}–${clock(end)}`).join(", ") || CLOSED_ROW[language];
const isAllDay = ([start, end]: [number, number]) => start === 0 && end === DAY;

/** The content with those week days' hours; the other days keep theirs, and special dates are untouched. */
export function withWeek<T extends Partial<Hours>>(content: T, days: ReadonlyArray<{ weekday: number; hours: DayHours }>, page: Page): T {
  const language = ((content as { language?: string }).language ?? page.language) === "ar" ? "ar" : "en", changed = new Map(days.map((day) => [day.weekday, day.hours]));
  const intervals: Interval[] = [], openingHours = WEEK.map((weekday) => {
    const hours = changed.get(weekday) ?? hoursOn(content, weekday);
    if (!hours) throw new DomainError("hours_unreadable", 422);
    const stored = changed.has(weekday) ? [] : content.openingWeek?.intervals.filter((each) => each.weekday === weekday) ?? [];
    intervals.push(...(stored.length ? stored : hours.map((range) => ({ weekday, startMinute: range[0], endMinute: range[1], allDay: isAllDay(range) }))));
    return { day: dayName(weekday, language), hours: rowText(hours, language) };
  });
  // a week with no open hour reads as "hours not set", so guests could order all day
  if (!intervals.length) throw new DomainError("hours_all_closed", 422);
  // the app writes a whole day as the same time twice, and midnight as 1440 or 0
  validateWeeklyHours(intervals.map((each) => ({ ...each, allDay: each.allDay || each.startMinute === each.endMinute, endMinute: each.endMinute % DAY })), false);
  return { ...content, openingHours, openingWeek: { timezone: content.openingWeek?.timezone ?? page.timeZone, intervals } };
}

/** The content with that date's own hours, in place of the ones the date had by itself. A longer special range it is in stays, for its other days. */
export function withDate<T extends Partial<Hours>>(content: T, date: string, hours: DayHours | null): T {
  const rest = (content.openingExceptions ?? []).filter((entry) => !isOnly(entry, date)), usual = hours ?? weekHoursInRange(content, rest, date);
  if (!usual) return { ...content, openingExceptions: rest };
  if (rest.length >= MAX_SPECIAL_DATES) throw new DomainError("too_many_special_dates", 422);
  return { ...content, openingExceptions: [...rest, { from: date, to: date, hours: usual.map(([startMinute, endMinute]) => ({ startMinute, endMinute })) }] };
}
const isOnly = (entry: Special, date: string) => entry.from === date && (entry.to || entry.from) === date;
/** The week day's hours, said again when a longer range of special dates would hide them; null when nothing does. */
function weekHoursInRange(content: Partial<Hours>, rest: Special[], date: string): DayHours | null {
  if (!rest.some((entry) => entry.from <= date && date <= (entry.to || entry.from))) return null;
  const usual = hoursOn(content, weekdayOf(date));
  if (!usual) throw new DomainError("hours_unreadable", 422);
  return usual;
}

export const withChange = <T extends Partial<Hours>>(content: T, change: HoursChange, page: Page): T =>
  change.kind === "week" ? withWeek(content, change.days, page) : withDate(content, change.date, change.hours);

/** One side as the change found it, and a print of how it left it. */
type Side = { print: string; week?: Pick<Partial<Hours>, "openingHours" | "openingWeek">; dates?: { removed: Array<[number, Special]>; added: number; had: boolean } };
/** `live` "draft": both sides were the same. */
export type HoursUndo = { draft: Side; live?: Side | "draft" };
/** An audit row holds 4 KB, its source included. */
const MAX_UNDO = 3_900;

const hoursPrint = (content: Partial<Hours>) => contentPrint([content.openingHours ?? null, content.openingWeek ?? null, content.openingExceptions ?? null]);
function sideOf(before: Partial<Hours>, after: Partial<Hours>, change: HoursChange): Side {
  const print = hoursPrint(after);
  if (change.kind === "week") return { print, week: { ...(before.openingHours ? { openingHours: before.openingHours } : {}), ...(before.openingWeek ? { openingWeek: before.openingWeek } : {}) } };
  const old = before.openingExceptions ?? [], removed = old.flatMap((entry, at): Array<[number, Special]> => isOnly(entry, change.date) ? [[at, entry]] : []);
  return { print, dates: { removed, added: (after.openingExceptions ?? []).length - (old.length - removed.length), had: Boolean(before.openingExceptions) } };
}
function backTo(content: Partial<Hours>, side: Side): Partial<Hours> {
  if (hoursPrint(content) !== side.print) throw new DomainError("hours_changed", 409);
  const next = { ...content };
  if (side.week) {
    delete next.openingHours; delete next.openingWeek;
    return { ...next, ...side.week };
  }
  const { removed, added, had } = side.dates!, entries = (content.openingExceptions ?? []).slice();
  entries.splice(entries.length - added, added);
  for (const [at, entry] of removed) entries.splice(at, 0, entry);
  if (had) next.openingExceptions = entries; else delete next.openingExceptions;
  return next;
}

const parse = (json: string) => JSON.parse(json) as Partial<Hours>;
/** Writes the change into both copies; `contents` is what the confirmation was made from, so a save since then refuses it. */
export async function changeHours(db: D1Database, input: PageActor, contents: PageContents, change: HoursChange, page: Page): Promise<HoursUndo> {
  const draft = parse(contents.draft), live = contents.live === null ? null : parse(contents.live);
  const nextDraft = withChange(draft, change, page), nextLive = live && withChange(live, change, page);
  const side = sideOf(draft, nextDraft, change), liveSide = live && nextLive ? sideOf(live, nextLive, change) : null;
  const undo: HoursUndo = { draft: side, ...(liveSide ? { live: JSON.stringify(liveSide) === JSON.stringify(side) ? "draft" as const : liveSide } : {}) };
  // before anything is written: a change with no way back is the app's
  if (new TextEncoder().encode(JSON.stringify({ undo })).byteLength > MAX_UNDO) throw new DomainError("hours_too_long", 422);
  await writeContents(db, input, contents, { draft: nextDraft, live: nextLive });
  return undo;
}

/** Puts both copies back, while both still have the hours that change left. */
export async function undoHoursChange(db: D1Database, input: PageActor, undo: HoursUndo): Promise<void> {
  const contents = await readContents(db, input);
  if ((contents.live === null) !== (undo.live === undefined)) throw new DomainError("hours_changed", 409);
  await writeContents(db, input, contents, { draft: backTo(parse(contents.draft), undo.draft),
    live: undo.live && contents.live !== null ? backTo(parse(contents.live), undo.live === "draft" ? undo.draft : undo.live) : null });
}
