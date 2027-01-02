// An example café for the report page in Telegram (apps/owner/report/): 61 days of made-up orders of a small café in Cairo, added
// up the way the Worker does. The same every time. The day that just ended is a Friday with 46 confirmed orders, 3 lost, 6 late
// ones, one fake and two quiet hours, and the day after it has booked orders. Used by the page in dev and by its tests; never in a build.
import type { CustomerCount, LateOrder, LostOrder, Quiet, ReportIdea, ReportPageAnswer, TimesDay } from "../../workers/phase1-foundation/src/domain/report-page";

type Day = ReportPageAnswer["sales"]["days"][number];
type Sold = Day["items"][number];

const TODAY = "2026-11-14", FRIDAY = "2026-11-13", EARLIER = 60, DAY_MS = 86_400_000;
const MENU: Array<[id: string, en: string, ar: string, price: number, weight: number]> = [
  ["flat-white", "Flat white", "فلات وايت", 75, 22], ["turkish", "Turkish coffee", "قهوة تركي", 40, 17], ["iced-latte", "Iced latte", "آيس لاتيه", 85, 12],
  ["cappuccino", "Cappuccino", "كابتشينو", 70, 11], ["mango", "Mango juice", "عصير مانجو", 65, 10], ["cheesecake", "Cheesecake", "تشيز كيك", 95, 8],
  ["tea-mint", "Mint tea", "شاي بالنعناع", 30, 8], ["croissant", "Butter croissant", "كرواسون زبدة", 55, 7], ["cookie", "Chocolate cookie", "كوكيز شوكولاتة", 45, 5],
  ["club", "Club sandwich", "كلوب ساندويتش", 120, 4], ["lemon-mint", "Lemon and mint", "ليمون بالنعناع", 50, 3], ["date-cake", "Date cake", "كيكة التمر", 80, 0],
];
/** How busy each hour from 9 AM is. */
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23], BUSY = [2, 4, 4, 3, 3, 3, 2, 2, 4, 5, 7, 10, 11, 7, 3];
/** Confirmed orders on a usual day, Sunday first. */
const USUAL = [27, 24, 26, 29, 41, 41, 35];

const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
/** Cairo is two hours ahead in November. */
const at = (day: string, hour: number, minute: number) => Date.parse(`${day}T00:00:00Z`) + ((hour - 2) * 60 + minute) * 60_000;

function random(seed: number) {
  let state = seed;
  return () => { state = (state * 1_103_515_245 + 12_345) % 2_147_483_648; return state / 2_147_483_648; };
}
function pick(weights: readonly number[], roll: number): number {
  let left = roll * weights.reduce((sum, weight) => sum + weight, 0);
  for (let index = 0; index < weights.length; index += 1) if ((left -= weights[index]!) < 0) return index;
  return weights.length - 1;
}

const OFFER = { key: "weekend", en: "Weekend 10% off", ar: "خصم 10% لنهاية الأسبوع" };
/** A meal offer, sold as one line: its two items together. */
const MEAL = { items: ["flat-white", "croissant"], name: "Flat white + Butter croissant", price: 115 };
/** `confirmed`: how many on the Friday. `until`: the day is not over, and only these hours have passed. `waiting`: not answered yet. */
type Shape = { confirmed?: number; until?: number; waiting?: Array<[hour: number, pounds: number]> };

/** One day's orders, its lost ones (`[hour, pounds, cancelled]`) and its late ones. */
function makeDay(day: string, next: () => number, { confirmed = 46, until = 24, waiting = [] }: Shape = {}): { sales: Day; times: TimesDay } {
  const friday = day === FRIDAY, quiet = friday ? [15, 16] : [];
  const count = friday ? confirmed : day === TODAY ? 14 : Math.round(USUAL[weekday(day)]! * (day > shift(TODAY, -31) ? 1 : 0.9) + next() * 5 - 2);
  const weights = HOURS.map((hour, index) => quiet.includes(hour) || hour >= until ? 0 : BUSY[index]!);
  const orders = Array.from({ length: count }, (_, index) => {
    // on the Friday every open hour but the two quiet ones has an order
    const open = HOURS.filter((hour) => !quiet.includes(hour));
    const lines = Array.from({ length: 1 + pick([4, 4, 2], next()) }, () => pick(MENU.map(([, , , , weight]) => weight), next()));
    return { hour: friday && index < open.length ? open[index]! : HOURS[pick(weights, next())]!, lines: [...new Set(lines)].map((item) => [item, next() < 0.25 ? 2 : 1] as const), mode: (["dine_in", "delivery", "pickup"] as const)[pick([6, 3, 1], next())]!, table: String(1 + Math.floor(next() * 12)) };
  });
  const lost: Array<[hour: number, pounds: number, cancelled: boolean]> = friday ? [[20, 145, true], [21, 190, true], [21, 115, false]]
    : day === TODAY ? [[12, 95, true], ...waiting.map(([hour, pounds]): [number, number, boolean] => [hour, pounds, false])] : Array.from({ length: pick([5, 3, 1], next()) }, () => [HOURS[pick(BUSY.map((weight) => weight * weight), next())]!, 70 + Math.floor(next() * 26) * 5, next() < 0.45]);

  const items = new Map<number, Sold>(), pairs = new Map<string, number>(), byHour = new Array<number>(24).fill(0), money: Record<string, number> = {}, tables: Record<string, number> = {};
  const modes: NonNullable<Day["sales"]>["modes"] = { dine_in: [0, 0, {}], delivery: [0, 0, {}], pickup: [0, 0, {}] };
  let total = 0, gifts = 0;
  const offer: NonNullable<Day["sales"]>["offers"][number] = [OFFER.key, OFFER.en, 0, {}, 0], gift: typeof offer = ["loyalty-gift", "Free Turkish coffee", 0, {}, 0];
  const use = (row: typeof offer, paid: number, off: number) => { row[2] += 1; row[3].EGP = (row[3].EGP ?? 0) + paid; row[4] += off; };
  for (const [index, order] of orders.entries()) {
    let paid = 0;
    byHour[order.hour]! += 1;
    for (const [item, quantity] of order.lines) {
      const [id, name, , price] = MENU[item]!, minor = price * quantity * 100;
      const row = items.get(item) ?? [name, 0, 0, {}, { id, money: {} }] as Sold;
      row[1] += quantity; row[2] += minor; row[3][order.hour] = (row[3][order.hour] ?? 0) + quantity; row[4]!.money[order.hour] = (row[4]!.money[order.hour] ?? 0) + minor;
      items.set(item, row);
      paid += minor;
    }
    for (const [a] of order.lines) for (const [b] of order.lines) if (a < b) pairs.set(`${a} ${b}`, (pairs.get(`${a} ${b}`) ?? 0) + 1);
    if (index % 12 === 7) {   // some orders have the meal offer too
      const row = items.get(-1) ?? [MEAL.name, 0, 0, {}, { meal: 1, members: MEAL.items, money: {} }] as Sold, minor = MEAL.price * 100;
      row[1] += 1; row[2] += minor; row[3][order.hour] = (row[3][order.hour] ?? 0) + 1; row[4]!.money[order.hour] = (row[4]!.money[order.hour] ?? 0) + minor;
      items.set(-1, row); paid += minor;
    }
    if ([5, 6].includes(weekday(day)) && index % 6 === 1) { const off = Math.round(paid / 1_000) * 100; paid -= off; use(offer, paid, off); }
    else if (gifts < 3 && order.lines.some(([item]) => item === 1) && paid > 4_000) { gifts += 1; paid -= 4_000; use(gift, paid, 4_000); }
    total += paid; money[order.hour] = (money[order.hour] ?? 0) + paid;
    const mode = modes[order.mode];
    mode[0] += 1; mode[1] += 1; mode[2].EGP = (mode[2].EGP ?? 0) + paid;
    if (order.mode === "dine_in") tables[order.table] = (tables[order.table] ?? 0) + 1;
  }
  const places = [...items.keys()], ignored = friday ? 1 : 0;
  const lostOf = (cancelled: boolean): [number, Record<string, number>] => { const found = lost.filter((each) => each[2] === cancelled); return [found.length, found.length ? { EGP: found.reduce((sum, each) => sum + each[1] * 100, 0) } : {}]; };
  const sales: Day = { day, orders: count + lost.length + ignored, confirmed: count, cancelled: lostOf(true)[0], ignored, byHour, confirmSeconds: 95 + Math.round(next() * 60), items: [...items.values()],
    sales: { total: { EGP: total }, unpriced: 0, hours: { EGP: money }, count: Object.fromEntries(byHour.flatMap((each, hour) => each ? [[hour, each]] : [])),
      lost: { cancelled: lostOf(true), ignored: [ignored, ignored ? { EGP: 9_000 } : {}], waiting: lostOf(false) }, modes, tables, offers: [offer, gift].filter((row) => row[2]),
      pairs: [...pairs].map(([key, each]) => { const [a, b] = key.split(" ").map(Number) as [number, number]; return [places.indexOf(a), places.indexOf(b), each]; }) } };

  type Waited = [hour: number, minute: number, minutes: number, table: string, mode?: "delivery" | "pickup"];
  const waited: Waited[] = friday
    ? [[21, 12, 14, "4"], [20, 47, 11, "", "delivery"], [21, 31, 9, "7"], [20, 18, 8, "2"], [21, 52, 7, "", "pickup"], [13, 5, 6, "9"]]
    : orders.filter((order) => next() < (order.hour === 20 || order.hour === 21 ? 0.22 : 0.03))
      .map((order): Waited => { const minute = Math.floor(next() * 60), minutes = 6 + Math.floor(next() * 7); return order.mode === "dine_in" ? [order.hour, minute, minutes, order.table] : [order.hour, minute, minutes, "", order.mode]; });
  const list = waited.map(([hour, minute, minutes, table, mode]): LateOrder => ({ at: at(day, hour, minute), hour, seconds: minutes * 60 + 20, table, ...(mode ? { mode } : {}), total: 15_500, currency: "EGP" })).sort((a, b) => b.seconds - a.seconds);
  // today's unanswered ones still wait, so they are not lost
  const lostList = lost.filter(([, , cancelled]) => cancelled || day !== TODAY).map(([hour, pounds, cancelled], index): LostOrder => ({ at: at(day, hour, 5 + index * 13), hour, reason: cancelled ? "cancelled" : "unanswered", total: pounds * 100, currency: "EGP" })).sort((a, b) => a.at - b.at);
  const perHour = (hours: number[]) => hours.reduce<Record<string, number>>((into, hour) => ({ ...into, [hour]: (into[hour] ?? 0) + 1 }), {});
  return { sales, times: { day, late: perHour(list.map((order) => order.hour)), lost: perHour(lost.filter(([, , cancelled]) => cancelled || day !== TODAY).map(([hour]) => hour)), list: list.slice(0, 20), lostList,
    ...(gift[2] ? { gifts: { orders: gift[2], offMinor: gift[4], currency: "EGP" } } : {}) } };
}

/** The night's ideas of the Friday, one for each area; Lost and Late ask for the same thing. */
const IDEAS: ReportIdea[] = [
  { area: "sales", en: "Offer the cookie with Turkish coffee.", ar: "اعرض الكوكيز مع القهوة التركي.", action: { kind: "offer", items: ["turkish", "cookie"] },
    why: { en: "In the last 30 days, 118 orders had only Turkish coffee. If 1 in 10 of them added the cookie, you would sell about EGP 530 more a month.", ar: "في آخر 30 يومًا، 118 طلبًا فيها قهوة تركي وحدها. لو أضاف 1 من كل 10 منهم الكوكيز، تزيد مبيعاتك حوالي 530 ج.م. في الشهر." } },
  { area: "lost", en: "Tonight from 8 to 10, take orders on two phones.", ar: "الليلة من 8 إلى 10، استقبل الطلبات على هاتفين.", action: { kind: "add_phone" },
    why: { en: "All three orders were lost at this time, and most late replies were then too.", ar: "الطلبات الثلاثة ضاعت في هذا الوقت، ومعظم الردود المتأخرة كانت فيه أيضًا." } },
  { area: "late", en: "Put a second phone on orders from 8 to 10.", ar: "خصّص هاتفًا ثانيًا للطلبات من 8 إلى 10.", action: { kind: "add_phone" }, why: { en: "5 of the 6 late replies were at this time.", ar: "5 من الردود الستة المتأخرة كانت في هذا الوقت." } },
  { area: "hours", en: "Try an offer from 3 to 5 only.", ar: "جرّب عرضًا من 3 إلى 5 فقط.", action: { kind: "offer", items: [] }, why: { en: "No order came in these two hours. Check the result after two weeks.", ar: "لم يصل أي طلب في هاتين الساعتين. راجع النتيجة بعد أسبوعين." } },
];

/** Who came back: 7 of 18 on the Friday; the other days and the ranges follow from their confirmed orders. */
function customersOf(days: readonly Day[]): NonNullable<ReportPageAnswer["customers"]> {
  const back = (day: string) => Math.round((Date.parse(`${TODAY}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY_MS);
  const count = (confirmed: number, looked: number): CustomerCount => {
    const left = Math.round(confirmed * 0.4), came = Math.round(left * 0.4), second = Math.round(came * 0.45);
    return { left, back: came, second, more: came - second, money: came ? { EGP: came * 17_500 } : {}, looked };
  };
  const lately = (size: number) => days.filter((day) => back(day.day) < size), all = (some: readonly Day[]) => some.reduce((sum, day) => sum + day.confirmed, 0);
  return { counts: { ...Object.fromEntries(lately(14).map((day) => [day.day, count(day.confirmed, 45 - back(day.day))])), "7": count(all(lately(7)) * 0.8, 45), "30": count(all(lately(30)) * 0.6, 45),
    [FRIDAY]: { left: 18, back: 7, second: 3, more: 4, money: { EGP: 124_000 }, looked: 44 } },
    stamps: { on: true, days: { ...Object.fromEntries(lately(30).map((day) => [day.day, [Math.round(day.confirmed * 0.3), day.confirmed % 4] as [number, number]])), [FRIDAY]: [15, 3] }, near: 5 } };
}

/** `state` changes the café: on the Friday "empty" had no orders, "dayoff" was a day off, "fine" had nothing lost or late, "worse" sold less
 *  than the Friday before, "old" kept no prices and no times. "today" is Saturday 3 PM with 2 orders waiting, "new" has no order yet.
 *  "ideas" has the night's own ideas for the Friday, "older" is an answer without the list of lost orders and without customers,
 *  "nonumber" had nobody leave a number on the Friday, and "nocard" has no stamp card. */
export function reportPageCafe(state = ""): ReportPageAnswer {
  const next = random(20_261_113), hour = state === "today" ? 15 : 0;
  const made = Array.from({ length: EARLIER }, (_, index) => makeDay(shift(TODAY, index - EARLIER), next, { confirmed: state === "worse" ? 29 : 46 }));
  if (state === "today") made.push(makeDay(TODAY, next, { until: hour, waiting: [[14, 185], [14, 125]] }));
  const days = made.map((each) => each.sales), times = made.map((each) => each.times);
  const quietOf = (some: readonly Day[]): Quiet => ({ by: "hours", open: HOURS.length, quiet: HOURS.filter((at) => some.every((day) => !day.byHour[at])) });
  const whole = days.filter((day) => day.day < TODAY), month = whole.slice(-30), monthTimes = times.filter((day) => day.day < TODAY).slice(-30);
  const unanswered = month.reduce((sum, day) => sum + day.sales!.lost.waiting[0], 0);
  const sumOf = (pickOf: (day: Day) => number) => month.reduce((sum, day) => sum + pickOf(day), 0);
  const totals = (day: Day) => ({ orders: day.confirmed, money: day.sales?.total ?? {} });
  const answer: ReportPageAnswer = {
    businessId: "bayt-el-bon", pageId: "main-branch", cafe: { en: "Bayt El Bon", ar: "بيت البن" },
    sales: { today: TODAY, hour, since: days[0]!.day, days, menu: MENU.map(([id, en, ar]) => [id, en, ar]) },
    advice: { today: TODAY, confirmed: sumOf((day) => day.confirmed),
      waiting: { orders: unanswered, money: { EGP: sumOf((day) => day.sales!.lost.waiting[1].EGP ?? 0) }, peak: { hour: 20, orders: Math.ceil(unanswered * 0.6) }, list: [] },
      stopped: [32_000, 25_000, 18_000, 15_000].map((minor) => ({ name: "", phone: "", orders: 0, lastDay: "", monthly: { EGP: minor } })), together: { item: { id: "turkish", name: "Turkish coffee" }, orders: 118, partner: { id: "cookie", name: "Chocolate cookie", minor: 4_500, currency: "EGP" } },
      slow: { hour: 20, minutes: 6, cancelled: monthTimes.reduce((sum, day) => sum + (day.lost["20"] ?? 0) + (day.lost["21"] ?? 0), 0) - Math.ceil(unanswered * 0.6), money: { EGP: 92_500 } },
      once: { people: 0, money: {}, list: [] }, offers: [{ id: OFFER.key, kind: "order_off", on: true, name: OFFER.en, i18n: { ar: { name: OFFER.ar } }, to: TODAY, pct: 10 }] },
    times: { minutes: 5, days: times.slice(-30) },
    quiet: { days: Object.fromEntries(Array.from({ length: 14 }, (_, back) => { const day = shift(TODAY, -back); return [day, quietOf(days.filter((each) => each.day === day))]; })), "7": quietOf(days.slice(-6)), "30": quietOf(days.slice(-29)) },
    next: hour < 12 ? { day: TODAY, booked: { orders: 3, money: { EGP: 64_000 }, first: 13 }, ending: [{ kind: "offer", en: OFFER.en, ar: OFFER.ar }] }
      : { day: shift(TODAY, 1), booked: { orders: 2, money: { EGP: 41_000 }, first: 17 }, ending: [] },
    soldOut: { [FRIDAY]: ["lemon-mint"], [TODAY]: [] },
    week: Object.fromEntries(whole.slice(-13).map((day) => { const was = days.find((each) => each.day === shift(day.day, -7)); return [day.day, was ? { now: totals(day), was: totals(was), hour: null } : null]; })),
    customers: customersOf(days),
  };
  const friday = whole[whole.length - 1]!, kept = answer.times.days;
  if (state === "today") {
    const was = days.find((day) => day.day === shift(TODAY, -7))!, now = days[days.length - 1]!, early = (counts: Record<string, number>) => Object.entries(counts).reduce((sum, [at, each]) => Number(at) < hour ? sum + each : sum, 0);
    answer.week[TODAY] = { now: totals(now), was: { orders: early(was.sales!.count), money: { EGP: early(was.sales!.hours.EGP!) } }, hour };
    answer.quiet.days[TODAY] = { by: "hours", open: hour - 9, quiet: HOURS.filter((at) => at < hour && !now.byHour[at]) };
  } else answer.quiet.days[TODAY] = { by: "hours", open: 0, quiet: [] };
  if (state === "empty" || state === "dayoff") { days.pop(); kept.pop(); answer.week[FRIDAY] = null; answer.soldOut = {}; }
  if (state === "dayoff") answer.quiet.days[FRIDAY] = { by: "hours", open: 0, quiet: [] };
  if (state === "ideas") answer.ideas = { [FRIDAY]: IDEAS };
  if (state === "older") { for (const day of kept) delete day.lostList; delete answer.customers; }
  if (state === "nonumber") answer.customers!.counts[FRIDAY] = { left: 0, back: 0, second: 0, more: 0, money: {}, looked: 44 };
  if (state === "nocard") answer.customers!.stamps = { on: false };
  if (state === "fine") {
    friday.cancelled = 0; friday.orders = friday.confirmed + friday.ignored; friday.sales!.lost = { ...friday.sales!.lost, cancelled: [0, {}], waiting: [0, {}] };
    kept[kept.length - 1] = { day: FRIDAY, late: {}, lost: {}, list: [], lostList: [] };
  }
  if (state === "old") { friday.sales = null; friday.items = []; kept.pop(); answer.week[FRIDAY] = null; delete answer.customers!.counts[FRIDAY]; }
  if (state === "new") {
    answer.sales.since = null; days.length = 0; kept.length = 0; answer.week = {}; answer.soldOut = {}; answer.next = { day: TODAY, booked: null, ending: [] };
    const none = { orders: 0, money: {} };
    answer.customers = { counts: {}, stamps: { on: false } };
    answer.advice = { ...answer.advice, stopped: [], confirmed: 0, waiting: { ...none, peak: null, list: [] }, together: null, slow: null, offers: [] };
    answer.quiet = { days: {}, "7": { by: "orders", open: 0, quiet: [] }, "30": { by: "orders", open: 0, quiet: [] } };
  }
  return answer;
}
