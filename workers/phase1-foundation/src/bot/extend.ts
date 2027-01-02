// Owns the conversation that gives a checkout offer, an item or meal offer, or a special menu another last day, from the buttons of the alert
// "ends tomorrow" (alerts.ts): for how long, the old and the new end, then the write after a yes. A press may come days later, so what it is
// about is read again each time. No model. Excludes the writes (extend-write.ts); a special menu goes on in its own steps (special-menu.ts),
// which show the change, the menus it meets and the yes.
import { shiftDay } from "../domain/cafe-day";
import { loadEditableCatalog } from "../domain/catalog-item-edit";
import { zonedTime } from "../domain/catalog-sold-out";
import { requireBusinessProFeature } from "../domain/entitlements";
import { dayIn } from "../domain/order-book";
import { listSchedules, type ScheduleRecord } from "../domain/schedules";
import { isSpecial } from "../domain/special-menu-days";
import { alertText } from "./alert-texts";
import { ask, cleared, dropPending, reply, type ActionContext } from "./chat";
import { extendText as words } from "./extend-texts";
import { extendDeal, extendOffer, offerCapabilities } from "./extend-write";
import { minuteNow } from "./hours-page";
import { botMay } from "./links";
import { dayMonth, plainName } from "./offer-words";
import { monthLater } from "./offer-times";
import { dealsForExtending } from "./offers";
import { readCafeDay } from "./report-numbers";
import type { ExtendDraft, SessionState } from "./session";
import { openSpecialMenu } from "./special-menu";
import { shortPrint } from "./special-menu-draft";
import { draftToChange } from "./special-menu-open";
import { shownName } from "./special-menu-preview";
import { MENU_CAPABILITY, refusalOf } from "./special-menu-save";
import { botText } from "./texts";

export type ExtendKind = ExtendDraft["kind"];
const KINDS: Readonly<Record<string, ExtendKind>> = { d: "deal", o: "offer", m: "menu" };
const MOST_LABEL = 50;

/** The button under what ends tomorrow. Telegram gives it 64 bytes, so it carries a print of the id; `to`: the last day the message said. */
export function extendButton(kind: ExtendKind, id: string, to: string, name: string): { text: string; callbackData: string } {
  const label = words.button(name);
  return { text: label.length > MOST_LABEL ? `${label.slice(0, MOST_LABEL - 1)}…` : label, callbackData: `e:${kind === "deal" ? "d" : kind === "offer" ? "o" : "m"}:${shortPrint(id)}:${to.replaceAll("-", "")}` };
}
export function extendFromData(data: string): ExtendDraft | null {
  const match = /^e:([dom]):([a-z0-9]{7}):(\d{4})(\d{2})(\d{2})$/.exec(data);
  return match && { kind: KINDS[match[1]!]!, print: match[2]!, to: `${match[3]}-${match[4]}-${match[5]}` };
}

interface Target {
  name: string;
  /** Its last day now; null: no end. */
  to: string | null;
  /** The minute it stops at on that day; null: the day's end. */
  minute: number | null;
  /** It may go on with no end. */
  endless: boolean;
  write: (state: SessionState, to: string | null, said: { old: string; done: string }) => Promise<SessionState>;
}

async function say(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> { await reply(ctx, text); return cleared(state); }
const after = async (state: SessionState, write: Promise<void>): Promise<SessionState> => { await write; return cleared(state); };

/** What the button is about, as it is now; or the line that refuses. */
async function readTarget(ctx: ActionContext, { kind, print }: ExtendDraft, today: string): Promise<Target | string> {
  const mine = ({ id }: { id: string }) => shortPrint(id) === print;
  const needs = kind === "menu" ? [MENU_CAPABILITY] : kind === "deal" ? ["page:edit", "page:publish"] : await offerCapabilities(ctx);
  for (const capability of needs) if (!await botMay(ctx.db, ctx.person, capability)) return botText.notAllowed;
  if (kind === "deal") {
    const { deals, nameOf } = await dealsForExtending(ctx), deal = deals.find(mine);
    return !deal?.on ? words.gone : { name: nameOf(deal), to: deal.to ?? null, minute: null, endless: true, write: (state, to, said) => after(state, extendDeal(ctx, deal.id, deal.to!, to, said)) };
  }
  if (kind === "offer") return offerTarget(ctx, (await listSchedules(ctx.db, ctx.person)).find((row) => row.kind === "offer" && mine(row)));
  try {
    await requireBusinessProFeature(ctx.db, ctx.person.businessId, "menuTimesEdit");
    const catalog = await loadEditableCatalog(ctx.db, ctx.person), time = (catalog.menuTimes ?? []).filter(isSpecial).find(mine);
    return !time ? words.gone : { name: alertText.menu(plainName(shownName(time))), to: time.to ?? null, minute: null, endless: true,
      write: (state, to) => openSpecialMenu(ctx, cleared(state), { ...draftToChange(catalog, time, today), to: to ?? undefined }) };
  } catch (error) { return refusalOf(error); }
}

async function offerTarget(ctx: ActionContext, row: ScheduleRecord | undefined): Promise<Target | string> {
  if (!row?.endsAtUtc || (row.state !== "active" && row.state !== "completed")) return words.gone;
  if (JSON.stringify(row.draft) !== JSON.stringify(row.published)) return words.unpublished;
  const { productIds = [], title, titleAr } = row.published as { productIds?: string[]; title?: string; titleAr?: string }, { timezone } = row, end = Date.parse(row.endsAtUtc);
  const names = titleAr || title ? [] : (await ctx.db.prepare(`SELECT COALESCE(json_extract(title_json,'$.ar'),json_extract(title_json,'$.en')) AS name FROM catalog_products WHERE page_id=? AND id IN (SELECT value FROM json_each(?)) LIMIT 2`)
    .bind(ctx.person.pageId, JSON.stringify(productIds)).all<{ name: string | null }>()).results;
  // one that stops at midnight has the day before as its last
  const last = dayIn(end - 1, timezone), stops = dayIn(end, timezone), minute = minuteNow(new Date(end), timezone);
  return { name: alertText.offer(plainName(titleAr || title || names.map(({ name }) => name ?? "").join("، "))), to: last, minute: stops === last ? minute : null, endless: false, write: (state, to, said) => {
    const [year, month, day] = (stops === last ? to! : shiftDay(to!, 1)).split("-").map(Number) as [number, number, number];
    return after(state, extendOffer(ctx, row, new Date(zonedTime(year, month, day, Math.floor(minute / 60), timezone, minute % 60)).toISOString(), said));
  } };
}

/** A pressed button of the alert. The same one pressed twice asks once. */
export async function pressExtend(ctx: ActionContext, state: SessionState, pressed: ExtendDraft): Promise<SessionState> {
  const open = state.draft?.extend;
  if (open?.print === pressed.print && open.kind === pressed.kind && open.to === pressed.to) return state;
  return step(ctx, { ...await dropPending(ctx, state), draft: { intent: "unclear", extend: pressed } }, pressed, false);
}
/** A button of the questions here. */
export async function chooseExtend(ctx: ActionContext, state: SessionState, choice: string): Promise<SessionState> {
  const draft = state.draft!.extend!, by = (["week", "month", "none"] as const).find((way) => choice === `extend:${way}`);
  return step(ctx, state, by ? { ...draft, by } : draft, choice === "yes" && draft.by !== undefined);
}

const newDay = (to: string, by: ExtendDraft["by"]) => by === "week" ? shiftDay(to, 7) : by === "month" ? monthLater(to) : null;

async function step(ctx: ActionContext, state: SessionState, draft: ExtendDraft, yes: boolean): Promise<SessionState> {
  const { today, timeZone } = await readCafeDay(ctx.db, ctx.person, ctx.now), target = await readTarget(ctx, draft, today);
  if (typeof target === "string") return say(ctx, state, target);
  const { name, to, minute, endless } = target, said = (day: string) => words.last(`${dayMonth(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : `/${day.slice(0, 4)}`}`, minute);
  if (to !== draft.to) return say(ctx, state, words.already(name, to && said(to)));
  if (to < today || (to === today && minute !== null && minute <= minuteNow(ctx.now, timeZone))) return say(ctx, state, words.ended(name, said(to)));
  const next = { ...state, draft: { intent: "unclear" as const, extend: draft } }, { by } = draft;
  if (!by) {
    const way = (each: "week" | "month") => ({ label: words.way(words.ways[each], dayMonth(newDay(to, each)!)), value: `extend:${each}` });
    return { ...await ask(ctx, next, words.howLong(name, said(to)), [way("week"), way("month"), ...(endless ? [{ label: words.ways.none, value: "extend:none" }] : []), { label: botText.buttons.no, value: "no" }], 1), awaiting: "choice" };
  }
  const day = newDay(to, by), until = day && said(day);
  if (yes || draft.kind === "menu") {
    try { return await target.write(state, day, { old: said(to), done: words.done(name, until) }); } catch (error) { return say(ctx, state, refusalOf(error)); }
  }
  return { ...await ask(ctx, next, words.confirm(name, said(to), until), [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }]), awaiting: "confirm" };
}
