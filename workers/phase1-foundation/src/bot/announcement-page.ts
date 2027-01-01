// Owns reading the announcements of the page as guests have them and as they will: the page's own one (no end), the planned ones that run or
// wait, which one guests see (the page shows one), and the moment a last day ends. Read only. Excludes words and writes.
import { shiftDay } from "../domain/cafe-day";
import { zonedTime } from "../domain/catalog-sold-out";
import { contentPrint } from "../domain/content-print";
import { localDay } from "../domain/loyalty";
import { hoursOn } from "../domain/opening-hours-edit";
import { pageAnnouncement, type AnnouncementWords } from "../domain/page-announcement";
import { announcementText } from "../domain/schedule-validation";
import { listSchedules, type ScheduleRecord } from "../domain/schedules";
import { announcementWords as say } from "./announcement-texts";
import type { ActionContext } from "./chat";
import { minuteNow, type HoursPage } from "./hours-page";

/** The page's own announcement among the planned ones. */
export const PAGE_OWN = "page";
export interface Announcement { id: string; text: AnnouncementWords; startsAtUtc: string | null; endsAtUtc: string | null; planned?: ScheduleRecord }
export interface Announcements {
  /** Started, the one guests see last; the page's own shows when there is none. */
  running: Announcement[];
  waiting: Announcement[];
  own: Announcement | null;
  /** The owner's draft has other words for the page's own one. */
  draftDiffers: boolean;
  /** What is there, for an Undo that must find it unchanged. */
  print: string;
}

export async function readAnnouncements(ctx: ActionContext, page: Pick<HoursPage, "contents">): Promise<Announcements> {
  const now = ctx.now.getTime(), { draft, live } = page.contents, text = pageAnnouncement(live ?? draft);
  const planned = (await listSchedules(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId }))
    .filter((each) => each.kind === "announcement" && (each.state === "active" || each.state === "scheduled") && each.published !== null && (!each.endsAtUtc || Date.parse(each.endsAtUtc) > now))
    .map((each): Announcement => ({ id: each.id, text: announcementText(each.published), startsAtUtc: each.startsAtUtc, endsAtUtc: each.endsAtUtc, planned: each }))
    // the order publishing applies them in: the last one is what guests see
    .sort((a, b) => (a.startsAtUtc ?? "").localeCompare(b.startsAtUtc ?? "") || a.id.localeCompare(b.id));
  const started = (each: Announcement) => !each.startsAtUtc || Date.parse(each.startsAtUtc) <= now;
  return { running: planned.filter(started), waiting: planned.filter((each) => !started(each)), own: text.ar || text.en ? { id: PAGE_OWN, text, startsAtUtc: null, endsAtUtc: null } : null,
    draftDiffers: live !== null && contentPrint(pageAnnouncement(draft)) !== contentPrint(text), print: contentPrint(planned.map(({ id, planned: row }) => [id, row!.revision, row!.generation])) };
}

/** Every one there is, the one guests see first. */
export const allOf = ({ running, waiting, own }: Announcements): Announcement[] => [...running].reverse().concat(own ?? [], waiting);

/** When a last day is over: midnight, or the closing time of today's hours when they run past it. */
export function endOf(day: string, page: HoursPage, now: Date): string {
  const past = day === page.today ? (hoursOn(page.shown, day, now) ?? []).flatMap(([start, end]) => end <= start ? [end] : []) : [], minute = Math.max(0, ...past);
  const [year, month, date] = shiftDay(day, 1).split("-").map(Number) as [number, number, number];
  return new Date(zonedTime(year, month, date, 0, page.timeZone, minute)).toISOString();
}

export function endText(endsAtUtc: string | null, page: HoursPage): string {
  if (!endsAtUtc) return say.untilRemoved;
  const at = new Date(endsAtUtc), day = localDay(at, page.timeZone), minute = minuteNow(at, page.timeZone);
  return minute ? say.untilTime(day, minute) : say.untilDay(shiftDay(day, -1), page.today);
}
