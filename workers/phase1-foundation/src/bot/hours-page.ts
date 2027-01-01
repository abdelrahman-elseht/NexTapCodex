// Owns what the bot reads before it says or changes anything about the opening hours: the stored hours of both copies, what guests have now
// (the published hours, a timed open or closed schedule, menu times) and the café's date and state at this moment. Read only. Excludes words.
import { BUSINESS_DAY_START_HOUR, shiftDay } from "../domain/cafe-day";
import { DomainError } from "../domain/errors";
import { localDay } from "../domain/loyalty";
import type { MenuTime } from "../domain/menu-times";
import { partsOf, type Hours } from "../domain/opening-hours-edit";
import { siteOpenState } from "../domain/order-rule";
import type { OrderTimes } from "../domain/order-times";
import { readContents, type PageContents } from "../domain/page-contents";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import type { ActionContext } from "./chat";

type Shown = Hours & Pick<BusinessProfileViewModel, "openOverride" | "openOverrideEndsAtUtc">;
export interface HoursPage {
  contents: PageContents;
  /** The hours and ordering times a change starts from: the live copy's. */
  stored: Hours & { orderTimes?: OrderTimes };
  /** What the owner's draft says differs from what is live. */
  draftDiffers: boolean;
  shown: Shown;
  /** The week comes from a timed schedule, which hides the page's own. */
  weekScheduled: boolean;
  /** A timed open or closed schedule running now, and when it ends (null: no end). */
  override: { open: boolean; until: number | null } | null;
  menuTimes: MenuTime[];
  language: string;
  timeZone: string;
  /** The café's date: after midnight still the day before while that night's hours run. */
  today: string;
}

const PATHS = ["openingHours", "openingWeek", "openingExceptions", "openOverride", "openOverrideEndsAtUtc"] as const;

/** Null for a page that was never published. */
export async function readHoursPage(ctx: ActionContext): Promise<HoursPage | null> {
  const scope = { businessId: ctx.person.businessId, pageId: ctx.person.pageId };
  const row = await ctx.db.prepare(`SELECT p.language, p.timezone, json_extract(pp.snapshot_json,${PATHS.map((path) => `'$.profile.${path}'`).join(",")}) AS shown,
      json_extract(pp.snapshot_json,'$.catalog.menuTimes') AS menuTimes,
      EXISTS(SELECT 1 FROM json_each(pp.snapshot_json,'$.scheduleEffects') e WHERE json_extract(e.value,'$.kind')='weekly_hours') AS scheduled
    FROM business_pages p JOIN page_publications pp ON pp.id=p.published_publication_id WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`)
    .bind(scope.pageId, scope.businessId).first<{ language: string; timezone: string | null; shown: string; menuTimes: string | null; scheduled: number }>();
  if (!row) return null;
  const contents = await readContents(ctx.db, scope), now = ctx.now.getTime();
  const values = JSON.parse(row.shown) as unknown[], shown = Object.fromEntries(PATHS.flatMap((path, at) => values[at] === null ? [] : [[path, values[at]]])) as unknown as Shown;
  const parse = (json: string) => JSON.parse(json) as HoursPage["stored"], hoursPart = (json: string) => { const { openingHours, openingWeek, openingExceptions } = parse(json); return JSON.stringify([openingHours, openingWeek, openingExceptions]); };
  const until = shown.openOverrideEndsAtUtc ? Date.parse(shown.openOverrideEndsAtUtc) : null;
  const timeZone = shown.openingWeek?.timezone || row.timezone || "Africa/Cairo", date = localDay(ctx.now, timeZone), { week, x } = partsOf(shown, ctx.now);
  const state = siteOpenState({ tz: timeZone, w: week ?? [], x }, now), minute = minuteNow(ctx.now, timeZone);
  return { contents, stored: parse(contents.live ?? contents.draft), draftDiffers: contents.live !== null && hoursPart(contents.live) !== hoursPart(contents.draft), shown, timeZone, language: row.language,
    weekScheduled: row.scheduled === 1, override: shown.openOverride && (until === null || until > now) ? { open: shown.openOverride === "open", until } : null,
    menuTimes: row.menuTimes ? JSON.parse(row.menuTimes) as MenuTime[] : [], today: state.open && state.row !== state.wd && minute < BUSINESS_DAY_START_HOUR * 60 ? shiftDay(date, -1) : date };
}

/** The minute of the day on the café's clock. */
export function minuteNow(at: Date, timeZone: string): number {
  const [hour, minute] = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at).split(":").map(Number);
  return hour! * 60 + minute!;
}

/** Open or closed now with these hours; null when none can be worked out. */
export function stateWith(page: HoursPage, hours: Partial<Hours>, now: Date): { open: boolean; at: number | null; wd: number } | null {
  const { week, x } = partsOf(hours, now);
  return week?.length ? siteOpenState({ tz: page.timeZone, w: week, x }, now.getTime()) : null;
}

export const unreadable = () => new DomainError("hours_unreadable", 422);
