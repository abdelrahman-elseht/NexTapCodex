// Owns the one suggestion of each area of the report page: the night's own idea for that day when the answer has one, or else the
// Sales page's ready-made advice (../order-history/advice/) in the page's own concrete words (ideas-copy.ts); none when the area
// has no problem. Also where each button opens in the owner app. Drawing is suggestion.tsx.
import type { ReportArea, ReportIdea, ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { suggest } from "../order-history/advice/index";
import type { Advice } from "../order-history/advice/types";
import { arabicNames } from "../order-history/sales";
import type { Locale } from "../order-history/sales-copy";
import { offerHash, type OfferStart } from "../screens/live-editor/editors/offer-start";
import { between, cash, glued, sums } from "./copy";
import { customersCopy } from "./customers-copy";
import { ideasCopy } from "./ideas-copy";
import { isRange, type View } from "./numbers";

export type Idea = { id: string; say: string; why: string; button: { name: string; path: string } | null; /** What the Late link calls it. */ short: string; /** A quiet line under the button. */ note?: string };
/** The places that can have a suggestion: the night's areas, and Customers, which the night has no idea for. */
export type IdeaPlace = ReportArea | "customers";
export type Ideas = Record<IdeaPlace, Idea | null>;

const pageOf = (answer: ReportPageAnswer) => `/owner/businesses/${encodeURIComponent(answer.businessId)}/pages/${encodeURIComponent(answer.pageId)}`;
/** Today's orders in the owner app. */
export const ordersPath = (answer: ReportPageAnswer) => `${pageOf(answer)}/order-history`;
export type Target = { go: "phones" } | { go: "offers"; start: OfferStart | null } | { go: "item"; key: string } | { go: Exclude<Advice["go"], "phones" | "offers" | "item"> };
/** The same places as Sales "What to do" (../screens/sales.tsx). */
export function pathTo(answer: ReportPageAnswer, target: Target): string {
  if (target.go === "offers") return `${pageOf(answer)}/pages${offerHash(target.start)}`;
  if (target.go === "phones") return `${pageOf(answer)}/pager-devices`;
  return `${ordersPath(answer)}#sales/${target.go === "item" ? `item/${encodeURIComponent(target.key)}` : `todo/${target.go}`}`;
}

// getting ready for a rush is no answer to a problem, so `busy` has no area here
const AREA: Record<string, ReportArea | null> = { waiting: "lost", slow: "late", quiet: "hours", busy: null };
const areaOf = (advice: Advice): ReportArea | null => advice.id in AREA ? AREA[advice.id]! : "sales";

/** Without a lost or late order there is nothing to put right; ready-made advice on quiet hours also needs an empty hour that day. */
const troubled = (view: View, area: ReportArea) => area === "lost" ? view.lost.orders > 0 : area === "late" ? view.late.orders > 0 : true;
const emptyHours = (view: View) => isRange(view.period) || (view.quiet?.quiet.length ?? 0) > 0;

export function ideasOf(answer: ReportPageAnswer, view: View, locale: Locale): Ideas {
  const ready = readyMade(answer, view.currency, locale), night = isRange(view.period) ? [] : answer.ideas?.[view.period] ?? [];
  // the regulars who stopped are suggested in Customers; in Sales only when the page has no Customers
  const stopped = view.customers ? ready.find((each) => each.id === "stopped") : undefined;
  const of = (area: ReportArea): Idea | null => {
    if (!troubled(view, area)) return null;
    const idea = night.find((each) => each.area === area), advice = ready.find((each) => each !== stopped && areaOf(each) === area);
    return idea ? nightIdea(answer, idea, locale) : advice && (area !== "hours" || emptyHours(view)) ? readyIdea(answer, advice, view.currency, locale) : null;
  };
  return { sales: of("sales"), lost: of("lost"), late: of("late"), hours: of("hours"),
    customers: stopped && view.customers?.count?.left ? messageIdea(answer, stopped, view.currency, locale) : null };
}

/** Late asks for what Lost already does: it then only points there. */
export const sameAsLost = ({ lost, late }: Ideas): boolean => Boolean(lost?.button && late?.button && lost.button.path === late.button.path);

function nightIdea(answer: ReportPageAnswer, { area, action, ...idea }: ReportIdea, locale: Locale): Idea {
  const t = ideasCopy[locale], menu = new Map(answer.sales.menu.map(([id, en, ar]) => [id, locale === "ar" ? ar : en]));
  const items = action.kind === "offer" ? action.items.flatMap((id) => menu.has(id) ? [{ id, name: menu.get(id)! }] : []) : [];
  const button = action.kind === "add_phone" ? { name: t.addPhone, path: pathTo(answer, { go: "phones" }) }
    : action.kind === "offer" ? { name: items.length ? t.prepare : t.create, path: pathTo(answer, { go: "offers", start: items.length ? { kind: "combo", items } : null }) }
    : action.kind === "item" ? { name: t.openItem, path: pathTo(answer, { go: "item", key: `i:${action.id}` }) } : null;
  const say = glued(idea[locale]);
  return { id: `night-${area}`, say, why: glued(idea.why[locale]), button, short: action.kind === "add_phone" ? t.anyPhone : say };
}

/** It opens the same list as Sales "What to do", where the owner sends each message. */
function messageIdea(answer: ReportPageAnswer, advice: Advice, currency: string, locale: Locale): Idea {
  const t = customersCopy[locale], people = answer.advice.stopped.length, say = glued(t.message(people));
  return { id: advice.id, say, why: glued(t.messageWhy(people, advice.amount ? cash(advice.amount, currency, locale) : "")), button: { name: t.see(people), path: pathTo(answer, advice) }, short: say, note: t.yourself };
}

const DAY_MS = 86_400_000;
function readyMade(answer: ReportPageAnswer, currency: string, locale: Locale): Advice[] {
  const { sales, advice } = answer, arabic = new Map(sales.menu.map(([id, , ar]) => [id, ar]));
  return suggest({ advice, data: locale === "ar" ? arabicNames(sales) : sales, currency, locale, skipped: new Set(),
    age: sales.since ? Math.max(0, Math.round((Date.parse(`${sales.today}T00:00:00Z`) - Date.parse(`${sales.since}T00:00:00Z`)) / DAY_MS)) : 0,
    itemName: (item) => locale === "ar" && item.id ? arabic.get(item.id) ?? item.name : item.name }).list;
}

/** The figures and the place are the advice's own; only its words are this page's. */
function readyIdea(answer: ReportPageAnswer, advice: Advice, currency: string, locale: Locale): Idea {
  const t = ideasCopy[locale], { waiting, slow, together } = answer.advice;
  const worth = advice.amount ? cash(advice.amount, currency, locale) : "";
  const idea = (say: string, why: string, name: string, target: Target = advice, short = say): Idea => ({ id: advice.id, say: glued(say), why: glued(why), button: { name, path: pathTo(answer, target) }, short: glued(short) });
  const phone = (from: number, why: string) => { const when = between(from, (from + 2) % 24, locale); return idea(t.twoPhones(when), why, t.addPhone, { go: "phones" }, t.secondPhone(when)); };
  if (advice.id === "waiting") {
    const why = t.waiting(waiting.orders, sums(waiting.money, currency, locale), waiting.peak?.orders ?? 0);
    return waiting.peak ? phone(waiting.peak.hour, why) : idea(t.review, why, t.seeOrders);
  }
  if (advice.id === "slow" && slow) return phone(slow.hour, t.slow(slow.minutes, slow.cancelled, sums(slow.money, currency, locale)));
  if (advice.go === "offers" && advice.start.kind === "day") return idea(t.quiet(advice.start.weekday, between(advice.start.from, advice.start.to % 24, locale)), t.quietWhy(worth), t.create);
  if (advice.go === "offers" && advice.start.kind === "combo" && together) {
    const [item, partner] = advice.start.items as [{ name: string }, { name: string }];
    return idea(t.combo(item.name, partner.name), t.comboWhy(together.orders, item.name, partner.name, worth), t.prepare);
  }
  if (advice.id === "stopped") return idea(t.stopped(answer.advice.stopped.length), t.stoppedWhy(worth), t.message);
  if (advice.id === "price") return idea(t.price(advice.title), t.priceWhy(worth), t.openItem);
  if (advice.id === "once") return idea(t.once(answer.advice.once.people), advice.line, t.message);
  if (advice.id === "unsold") return idea(t.unsold, advice.line, t.seeItems);
  // these two name their item or offer, and their own line says the time
  if (advice.go === "item") {
    const [, en, ar] = answer.sales.menu.find(([id]) => advice.key === `i:${id}`) ?? ["", advice.key.slice(2), advice.key.slice(2)];
    return idea(t.falling(locale === "ar" ? ar : en), advice.line, t.openItem);
  }
  const start = advice.go === "offers" && advice.start.kind === "deal" ? advice.start.id : "", deal = answer.advice.offers.find((each) => each.id === start);
  return idea(t.offer(deal?.i18n?.[locale]?.name ?? deal?.name ?? ""), advice.line, t.changeOffer);
}
