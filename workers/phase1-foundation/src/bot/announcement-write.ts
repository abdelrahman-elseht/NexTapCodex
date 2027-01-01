// Owns the confirmed writes of an announcement and their Undo, through confirmed-change.ts, in the places the owner app uses: one with an end
// is a planned announcement that starts now (domain/schedules.ts), one until it is removed is the page's own (domain/page-announcement.ts). The
// page shows one at a time, so the planned ones that run are ended with it, as the app does. Excludes the steps before a yes (announcement.ts).
import { DomainError } from "../domain/errors";
import { changePageAnnouncement, undoPageAnnouncement, type AnnouncementUndo, type AnnouncementWords } from "../domain/page-announcement";
import { readContents } from "../domain/page-contents";
import { cancelSchedule, listSchedules, publishSchedule, saveScheduleDraft, type ScheduleRecord } from "../domain/schedules";
import { PAGE_OWN, readAnnouncements, type Announcement, type Announcements } from "./announcement-page";
import { announcementWords as say } from "./announcement-texts";
import type { ActionContext } from "./chat";
import { runLiveChange, undoLiveChange } from "./confirmed-change";
import type { HoursPage } from "./hours-page";

export const ANNOUNCEMENT_POSTED = "telegram.announcement.post", ANNOUNCEMENT_REMOVED = "telegram.announcement.remove";
/** The owner app's schedule routes ask for the first two; the page's own announcement is page editing. */
const PLANNED = ["schedule:manage", "page:publish"], OWN = ["page:edit", "page:publish"];
export const capabilitiesOf = (own: boolean, planned: boolean): string[] => [...new Set([...(own ? OWN : []), ...(planned ? PLANNED : [])])];

interface Recorded {
  /** The planned one this change made. */
  made?: string | undefined;
  own?: AnnouncementUndo | undefined;
  /** The planned one guests saw that this change ended. */
  ended?: string | undefined;
  /** The planned ones as the change left them. */
  print: string;
}

const scope = ({ person }: ActionContext) => ({ businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId });
const refusals = { announcement_undo_too_long: say.inApp, announcement_changed: say.changedSince };
const fence = (row: ScheduleRecord) => ({ id: row.id, expectedRevision: row.revision, expectedGeneration: row.generation, idempotencyKey: crypto.randomUUID() });
const end = (ctx: ActionContext, row: ScheduleRecord) => cancelSchedule(ctx.db, { ...scope(ctx), ...fence(row), cancelledAt: ctx.now.toISOString() });

const plan = (ctx: ActionContext, each: Pick<ScheduleRecord, "timezone" | "startsAtUtc" | "endsAtUtc" | "draft">) => saveScheduleDraft(ctx.db, { ...scope(ctx), id: crypto.randomUUID(), kind: "announcement",
  expectedRevision: 0, expectedGeneration: 0, timezone: each.timezone, allDay: false, startsAtUtc: each.startsAtUtc, endsAtUtc: each.endsAtUtc, draft: each.draft, updatedAt: ctx.now.toISOString(), idempotencyKey: crypto.randomUUID() });
const publish = (ctx: ActionContext, row: ScheduleRecord) => publishSchedule(ctx.db, { ...scope(ctx), ...fence(row), operationId: crypto.randomUUID(), publishedAt: ctx.now.toISOString() });

/** `first` is taken back by `back` when the rest refuses, so a refusal leaves nothing half done. */
async function together<T>(first: T, back: (done: T) => Promise<unknown>, rest: (done: T) => Promise<void>): Promise<T> {
  try { await rest(first); } catch (error) { await back(first); throw error; }
  return first;
}

/** `endsAtUtc` null: until the owner removes it. */
export const postAnnouncement = (ctx: ActionContext, page: HoursPage, there: Announcements, words: AnnouncementWords, endsAtUtc: string | null, done: string) => runLiveChange(ctx, {
  operation: ANNOUNCEMENT_POSTED, entityType: "page_announcement", capabilities: capabilitiesOf(!endsAtUtc, Boolean(endsAtUtc) || there.running.length > 0), refusals, done,
  write: async () => {
    const replace = async () => { for (const { planned } of there.running) await end(ctx, planned!); };
    let made: string | undefined, own: AnnouncementUndo | undefined;
    if (endsAtUtc) {
      const message = Object.fromEntries(Object.entries(words).filter(([, text]) => text));
      made = (await together(await plan(ctx, { timezone: page.timeZone, startsAtUtc: ctx.now.toISOString(), endsAtUtc, draft: { message } }), (row) => end(ctx, row), async (row) => { await replace(); await publish(ctx, row); })).id;
    } else own = await together(await changePageAnnouncement(ctx.db, scope(ctx), page.contents, words), (undo) => undoPageAnnouncement(ctx.db, scope(ctx), undo), replace);
    return { entityId: made ?? ctx.person.pageId, showSchedule: made, recorded: { ...await left(ctx), made, own, ended: there.running.at(-1)?.id } satisfies Recorded };
  },
});

export const removeAnnouncement = (ctx: ActionContext, page: HoursPage, gone: Announcement) => runLiveChange(ctx, {
  operation: ANNOUNCEMENT_REMOVED, entityType: "page_announcement", capabilities: capabilitiesOf(gone.id === PAGE_OWN, gone.id !== PAGE_OWN), refusals, done: say.removed,
  write: async () => {
    const own = gone.planned ? undefined : await changePageAnnouncement(ctx.db, scope(ctx), page.contents, { ar: "", en: "" });
    if (gone.planned) await end(ctx, gone.planned);
    return { entityId: gone.planned?.id ?? ctx.person.pageId, recorded: { ...await left(ctx), own, ended: gone.planned?.id } satisfies Recorded };
  },
});

const left = async (ctx: ActionContext) => ({ print: (await readAnnouncements(ctx, { contents: await readContents(ctx.db, scope(ctx)) })).print });

/** Ends what the change made and brings back what it ended, as a new planned one with the same words and times; only while nothing changed since. */
export async function undoAnnouncement(ctx: ActionContext, row: { id: string; operation: string; metadata_json: string }): Promise<void> {
  const { made, own, ended, print } = JSON.parse(row.metadata_json) as Recorded, posted = row.operation === ANNOUNCEMENT_POSTED;
  await undoLiveChange(ctx, row.id, {
    capabilities: capabilitiesOf(Boolean(own), Boolean(made || ended)), refusals, done: posted ? say.undonePost : say.undoneRemove,
    write: async () => {
      const changed = () => new DomainError("announcement_changed", 409);
      if ((await left(ctx)).print !== print) throw changed();
      const rows = await listSchedules(ctx.db, scope(ctx)), before = rows.find((each) => each.id === ended);
      const back = before?.published && (!before.endsAtUtc || Date.parse(before.endsAtUtc) > ctx.now.getTime()) ? before : null;
      // one whose time is over stays gone; there is nothing else to bring back after a removal
      if (!posted && !own && !back) throw changed();
      if (own) await undoPageAnnouncement(ctx.db, scope(ctx), own);
      const mine = rows.find((each) => each.id === made);
      if (mine) await end(ctx, mine);
      if (!back) return {};
      return { showSchedule: (await publish(ctx, await plan(ctx, { ...back, draft: back.published }))).id };
    },
  });
}
