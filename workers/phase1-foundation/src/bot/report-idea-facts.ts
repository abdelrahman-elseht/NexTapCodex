// Owns the facts the night's ideas may rest on: what one café day, and the weeks before it, show as a problem or a chance, each
// with what the owner can do about it, the hours and menu items it names and its "why" in both languages. Code counts all of it
// from sums that exist. The money is only in the `why`: the model never gets it, nor anything about a guest. Pure.
// Excludes the reads (report-ideas.ts), the words (report-idea-words.ts) and the check of the model's answer (report-idea-check.ts).
import { shiftDay } from "../domain/cafe-day";
import { FALLING_DAYS, fallenItem, QUIET_DAYS } from "../domain/offer-ideas";
import type { Together } from "../domain/order-advice";
import type { ReportArea, ReportIdea, TimesDay } from "../domain/report-page";
import { change, ordersByHour, quietHoursIn, totals, weekBefore, type PageSales } from "./report-numbers";
import { lateWords, lostWords, moneyWords, ordersAr, ordersEn, spanWords, type Both, type Span } from "./report-idea-words";

export type IdeaAction = ReportIdea["action"]["kind"];
export type FactItem = { id: string; en: string; ar: string };
/** `line`: what the model reads. `actions`: what the owner can do about it, none for a fact that is only there for context; `why`
 *  is on every other one. */
export type Fact = { id: string; kind: "lost" | "late" | "together" | "fell" | "sold_out" | "quiet" | "sales" | "busy"; area: ReportArea; line: string; actions: IdeaAction[];
  span?: Span; items: FactItem[]; why?: Both };

export type FactsInput = { sales: PageSales; day: string; /** Absent when the day's full orders could not be read. */ times: TimesDay | undefined; minutes: number;
  together: Together | null; /** Ids sold out on the day and the day before. */ soldOut: ReadonlySet<string>; /** The ideas of the last days, so the same offer is not asked for again. */ recent: readonly ReportIdea[] };

/** One in this many of the lone orders is assumed to add the second item: the owner app's own assumption. */
const ONE_IN = 10;
/** One cancelled or one late order is no pattern. */
const PATTERN = 2, WINDOW = 3, GAP = 2, SOLD_OUT_NAMED = 2;
/** A gap is a chance when its hours usually sell this share of the other hours or less, over the last 4 weeks. */
const USUALLY_QUIET = 0.6, WEEKS_KNOWN = 7;
/** A longer name does not fit in one short sentence. */
const NAME_LENGTH = 40, NAME_WORDS = 5;

/** The 1 to 3 hours in a row that hold most of them; the shortest and earliest on a tie. */
function worst(hours: Record<string, number>): (Span & { count: number }) | null {
  let found: (Span & { count: number }) | null = null;
  for (let size = 1; size <= WINDOW; size += 1) for (let from = 0; from + size <= 24; from += 1) {
    let count = 0;
    for (let hour = from; hour < from + size; hour += 1) count += hours[hour] ?? 0;
    if (count > (found?.count ?? 0)) found = { from, to: from + size, count };
  }
  return found;
}

/** The longest run of hours with no order that has orders before and after it: opening late and closing early are not gaps. */
function gapOf(sales: PageSales, day: string): (Span & { usual: boolean }) | null {
  const counts = ordersByHour(sales.days.filter((each) => each.day === day)), quiet = new Set(quietHoursIn(sales, day, day).quiet);
  let found: Span | null = null;
  for (let from = 0; from < 24; from += 1) {
    if (!quiet.has(from) || quiet.has(from - 1) || !counts[from - 1]) continue;
    let to = from;
    while (quiet.has(to)) to += 1;
    if (counts[to] && to - from >= Math.max(GAP, found ? found.to - found.from + 1 : 0)) found = { from, to };
  }
  if (!found) return null;
  const before = sales.days.filter((each) => each.day < day && each.day >= shiftDay(day, -QUIET_DAYS) && each.confirmed);
  if (before.length < WEEKS_KNOWN) return { ...found, usual: false };
  const usual = ordersByHour(before), open = usual.filter(Boolean), inGap = usual.slice(found.from, found.to);
  const average = (each: number[]) => each.reduce((sum, count) => sum + count, 0) / (each.length || 1);
  return average(inGap) <= average(open) * USUALLY_QUIET ? { ...found, usual: true } : null;
}

/** The one currency these days sold in; null with more than one, or none. */
function oneCurrency(sales: PageSales, from: string): string | null {
  const all = new Set(sales.days.filter((day) => day.day >= from).flatMap((day) => Object.keys(day.sales?.total ?? {})));
  return all.size === 1 ? [...all][0]! : null;
}

export function factsOf({ sales, day, times, minutes, together, soldOut, recent }: FactsInput): Fact[] {
  const facts: Array<Omit<Fact, "id">> = [], today = sales.days.find((each) => each.day === day);
  const menu = new Map(sales.menu.filter(([, en, ar, hidden]) => !hidden && [en, ar].every((name) => name.length <= NAME_LENGTH && name.split(/\s+/).length <= NAME_WORDS)).map(([id, en, ar]) => [id, { id, en, ar }]));
  const offered = (...ids: string[]) => recent.some(({ action }) => action.kind === "offer" ? action.items.some((id) => ids.includes(id)) : action.kind === "item" && ids.includes(action.id));

  const lost = times && worst(times.lost), list = times?.lostList ?? [];
  if (times && lost) {
    const inSpan = list.filter((order) => order.hour >= lost.from && order.hour < lost.to), unanswered = inSpan.filter((order) => order.reason === "unanswered").length;
    if (lost.count >= PATTERN || unanswered) {
      // real money only: every one of them listed, with its price, in one currency
      const currency = inSpan[0]?.currency, whole = inSpan.length === lost.count && currency !== undefined && inSpan.every((order) => order.total !== undefined && order.currency === currency);
      facts.push({ kind: "lost", area: "lost", actions: ["add_phone", "none"], span: lost, items: [],
        line: `${ordersEn(lost.count)} lost ${spanWords(lost).en}${inSpan.length === lost.count ? `: ${lost.count - unanswered} cancelled, ${unanswered} never answered` : ""}`,
        why: lostWords(lost.count, lost, whole ? moneyWords(inSpan.reduce((sum, order) => sum + order.total!, 0), currency) : null) });
    }
  }
  const late = times && worst(times.late);
  if (late && late.count >= PATTERN) {
    facts.push({ kind: "late", area: "late", actions: ["add_phone", "none"], span: late, items: [], line: `${ordersEn(late.count)} waited over ${minutes} minutes for an answer ${spanWords(late).en}`, why: lateWords(late.count, minutes, late) });
  }

  const item = together?.item.id ? menu.get(together.item.id) : undefined, partner = together?.partner.id ? menu.get(together.partner.id) : undefined;
  const sold = sales.days.filter((each) => each.day >= shiftDay(day, -QUIET_DAYS)).flatMap((each) => each.items);
  const inMeal = (...ids: string[]) => sold.some(([, , , , extra]) => extra?.meal && ids.every((id) => extra.members?.includes(id)));
  if (together && item && partner && !inMeal(item.id, partner.id) && !offered(item.id, partner.id)) {
    const more = moneyWords(Math.floor(together.orders * together.partner.minor / ONE_IN / 100) * 100, together.partner.currency);
    facts.push({ kind: "together", area: "sales", actions: ["offer"], items: [item, partner], line: `In 30 days ${ordersEn(together.orders)} had only ${item.en}. Guests who add something to it mostly add ${partner.en}`,
      why: { en: `In the last 30 days, ${ordersEn(together.orders)} had only ${item.en}. If 1 in 10 adds ${partner.en}, that is about ${more.en} more a month.`,
        ar: `في آخر 30 يومًا، ${ordersAr(together.orders)} فيها ${item.ar} فقط. لو أضاف 1 من كل 10 منها ${partner.ar}، تزيد مبيعاتك حوالي ${more.ar} في الشهر.` } });
  }
  const since = shiftDay(sales.today, -FALLING_DAYS), currency = oneCurrency(sales, since);
  const fell = sales.since !== null && sales.since <= since && currency ? fallenItem(sales.days, sales.today, new Set(menu.keys())) : null, fallen = fell && menu.get(fell.id);
  if (fell && fallen && !soldOut.has(fell.id) && !offered(fell.id)) {
    const less = moneyWords(fell.dropMinor, currency!);
    facts.push({ kind: "fell", area: "sales", actions: ["offer", "item"], items: [fallen], line: `${fallen.en} sold ${fell.now} in the last 4 weeks and ${fell.before} in the 4 weeks before`,
      why: { en: `${fallen.en} sold ${fell.now} in the last 4 weeks and ${fell.before} in the 4 before, ${less.en} less.`,
        ar: `بيع من ${fallen.ar} في آخر 4 أسابيع ${fell.now}، وفي الأربعة التي قبلها ${fell.before}، أي أقل بقيمة ${less.ar}.` } });
  }
  for (const gone of [...soldOut].flatMap((id) => menu.get(id) ?? []).slice(0, SOLD_OUT_NAMED)) {
    facts.push({ kind: "sold_out", area: "sales", actions: ["none"], items: [gone], line: `${gone.en} was sold out on this day and the day before`,
      why: { en: `${gone.en} was sold out two days in a row.`, ar: `نفد ${gone.ar} يومين متتاليين.` } });
  }
  const gap = today && gapOf(sales, day);
  if (gap) {
    const when = spanWords(gap);
    facts.push({ kind: "quiet", area: "hours", actions: ["offer"], span: gap, items: [], line: `No order ${when.en}${gap.usual ? "; these hours are usually quiet too" : ""}`,
      why: { en: `No order arrived ${when.en}${gap.usual ? ", and these hours are usually quiet" : ""}.`, ar: `لم يصل أي طلب ${when.ar}${gap.usual ? "، وهذا الوقت هادئ عادةً" : ""}.` } });
  }

  if (facts.length && today) {
    const week = weekBefore(sales, day), percent = week && change(week.now.money, week.was.money);
    facts.push({ kind: "sales", area: "sales", actions: [], items: [], line: `${ordersEn(totals([today], sales.today).orders)} confirmed${percent ? `, ${Math.abs(percent)}% ${percent > 0 ? "more" : "less"} sales than the same day a week before` : ""}` });
    const counts = ordersByHour([today]), most = Math.max(...counts), hour = counts.indexOf(most);
    if (most >= GAP) facts.push({ kind: "busy", area: "hours", actions: [], items: [], line: `The busiest hour was ${spanWords({ from: hour, to: hour + 1 }).en}, ${ordersEn(most)}` });
  }
  return facts.map((fact, index) => ({ id: `f${index + 1}`, ...fact }));
}
