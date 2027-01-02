// An example café for the report page in Telegram (apps/owner/report/): 61 days of made-up orders of a small café in Cairo, added
// up the way the Worker does. The same every time. The day that just ended is a Friday with 46 confirmed orders, 3 lost, 6 late
// ones and two quiet hours. Used by the page in dev and by its tests; never in a build.
import type { LateOrder, Quiet, ReportPageAnswer, TimesDay } from "../../workers/phase1-foundation/src/domain/report-page";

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

/** One day's orders, its lost ones (`[hour, pounds, cancelled]`) and its late ones. */
function makeDay(day: string, next: () => number): { sales: Day; times: TimesDay } {
  const friday = day === FRIDAY, quiet = friday ? [15, 16] : [];
  const count = friday ? 46 : Math.round(USUAL[weekday(day)]! * (day > shift(TODAY, -31) ? 1 : 0.9) + next() * 5 - 2);
  const weights = HOURS.map((hour, index) => quiet.includes(hour) ? 0 : BUSY[index]!);
  const orders = Array.from({ length: count }, (_, index) => {
    // on the Friday every open hour but the two quiet ones has an order
    const open = HOURS.filter((hour) => !quiet.includes(hour));
    const lines = Array.from({ length: 1 + pick([4, 4, 2], next()) }, () => pick(MENU.map(([, , , , weight]) => weight), next()));
    return { hour: friday && index < open.length ? open[index]! : HOURS[pick(weights, next())]!, lines: [...new Set(lines)].map((item) => [item, next() < 0.25 ? 2 : 1] as const), mode: (["dine_in", "delivery", "pickup"] as const)[pick([6, 3, 1], next())]!, table: String(1 + Math.floor(next() * 12)) };
  });
  const lost: Array<[hour: number, pounds: number, cancelled: boolean]> = friday ? [[20, 145, true], [21, 190, true], [21, 115, false]]
    : Array.from({ length: pick([5, 3, 1], next()) }, () => [HOURS[pick(BUSY.map((weight) => weight * weight), next())]!, 70 + Math.floor(next() * 26) * 5, next() < 0.45]);

  const items = new Map<number, Sold>(), pairs = new Map<string, number>(), byHour = new Array<number>(24).fill(0), money: Record<string, number> = {}, tables: Record<string, number> = {};
  const modes: NonNullable<Day["sales"]>["modes"] = { dine_in: [0, 0, {}], delivery: [0, 0, {}], pickup: [0, 0, {}] };
  let total = 0;
  for (const order of orders) {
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
    total += paid; money[order.hour] = (money[order.hour] ?? 0) + paid;
    const mode = modes[order.mode];
    mode[0] += 1; mode[1] += 1; mode[2].EGP = (mode[2].EGP ?? 0) + paid;
    if (order.mode === "dine_in") tables[order.table] = (tables[order.table] ?? 0) + 1;
  }
  const places = [...items.keys()];
  const lostOf = (cancelled: boolean): [number, Record<string, number>] => { const found = lost.filter((each) => each[2] === cancelled); return [found.length, found.length ? { EGP: found.reduce((sum, each) => sum + each[1] * 100, 0) } : {}]; };
  const sales: Day = { day, orders: count + lost.length, confirmed: count, cancelled: lostOf(true)[0], ignored: 0, byHour, confirmSeconds: 95 + Math.round(next() * 60), items: [...items.values()],
    sales: { total: { EGP: total }, unpriced: 0, hours: { EGP: money }, count: Object.fromEntries(byHour.flatMap((each, hour) => each ? [[hour, each]] : [])),
      lost: { cancelled: lostOf(true), ignored: [0, {}], waiting: lostOf(false) }, modes, tables, offers: [],
      pairs: [...pairs].map(([key, each]) => { const [a, b] = key.split(" ").map(Number) as [number, number]; return [places.indexOf(a), places.indexOf(b), each]; }) } };

  type Waited = [hour: number, minute: number, minutes: number, table: string, mode?: "delivery" | "pickup"];
  const waited: Waited[] = friday
    ? [[21, 12, 14, "4"], [20, 47, 11, "", "delivery"], [21, 31, 9, "7"], [20, 18, 8, "2"], [21, 52, 7, "", "pickup"], [13, 5, 6, "9"]]
    : orders.filter((order) => next() < (order.hour === 20 || order.hour === 21 ? 0.22 : 0.03))
      .map((order): Waited => { const minute = Math.floor(next() * 60), minutes = 6 + Math.floor(next() * 7); return order.mode === "dine_in" ? [order.hour, minute, minutes, order.table] : [order.hour, minute, minutes, "", order.mode]; });
  const list = waited.map(([hour, minute, minutes, table, mode]): LateOrder => ({ at: at(day, hour, minute), hour, seconds: minutes * 60 + 20, table, ...(mode ? { mode } : {}), total: 15_500, currency: "EGP" })).sort((a, b) => b.seconds - a.seconds);
  const perHour = (hours: number[]) => hours.reduce<Record<string, number>>((into, hour) => ({ ...into, [hour]: (into[hour] ?? 0) + 1 }), {});
  return { sales, times: { day, late: perHour(list.map((order) => order.hour)), lost: perHour(lost.map(([hour]) => hour)), list: list.slice(0, 20) } };
}

/** `state` changes the Friday: "empty" had no orders, "fine" nothing lost or late, "old" kept no prices and no times. */
export function reportPageCafe(state = ""): ReportPageAnswer {
  const next = random(20_261_113);
  const made = Array.from({ length: EARLIER }, (_, index) => makeDay(shift(TODAY, index - EARLIER), next));
  const days = made.map((each) => each.sales), times = made.map((each) => each.times);
  const quietOf = (some: readonly Day[]): Quiet => ({ by: "hours", open: HOURS.length, quiet: HOURS.filter((hour) => some.every((day) => !day.byHour[hour])) });
  const month = days.slice(-30), monthTimes = times.slice(-30);
  const unanswered = month.reduce((sum, day) => sum + day.sales!.lost.waiting[0], 0);
  const sumOf = (pickOf: (day: Day) => number) => month.reduce((sum, day) => sum + pickOf(day), 0);
  const totals = (day: Day) => ({ orders: day.confirmed, money: day.sales?.total ?? {} });
  const answer: ReportPageAnswer = {
    businessId: "bayt-el-bon", pageId: "main-branch", cafe: { en: "Bayt El Bon", ar: "بيت البن" },
    sales: { today: TODAY, hour: 0, since: days[0]!.day, days, menu: MENU.map(([id, en, ar]) => [id, en, ar]) },
    advice: { today: TODAY, confirmed: sumOf((day) => day.confirmed),
      waiting: { orders: unanswered, money: { EGP: sumOf((day) => day.sales!.lost.waiting[1].EGP ?? 0) }, peak: { hour: 20, orders: Math.ceil(unanswered * 0.6) }, list: [] },
      stopped: [], together: { item: { id: "turkish", name: "Turkish coffee" }, orders: 118, partner: { id: "cookie", name: "Chocolate cookie", minor: 4_500, currency: "EGP" } },
      slow: { hour: 20, minutes: 6, cancelled: monthTimes.reduce((sum, day) => sum + (day.lost["20"] ?? 0) + (day.lost["21"] ?? 0), 0) - Math.ceil(unanswered * 0.6), money: { EGP: 92_500 } },
      once: { people: 0, money: {}, list: [] }, offers: [] },
    times: { minutes: 5, days: monthTimes },
    quiet: { days: Object.fromEntries(Array.from({ length: 14 }, (_, back) => { const day = shift(TODAY, -back); return [day, quietOf(days.filter((each) => each.day === day))]; })), "7": quietOf(days.slice(-6)), "30": quietOf(days.slice(-29)) },
    week: Object.fromEntries(days.slice(-13).map((day) => { const was = days.find((each) => each.day === shift(day.day, -7)); return [day.day, was ? { now: totals(day), was: totals(was), hour: null } : null]; })),
  };
  const friday = days[days.length - 1]!, kept = answer.times.days;
  if (state === "empty") { days.pop(); kept.pop(); answer.week[FRIDAY] = null; }
  if (state === "fine") {
    friday.cancelled = 0; friday.orders = friday.confirmed; friday.sales!.lost = { cancelled: [0, {}], ignored: [0, {}], waiting: [0, {}] };
    kept[kept.length - 1] = { day: FRIDAY, late: {}, lost: {}, list: [] };
  }
  if (state === "old") { friday.sales = null; friday.items = []; kept.pop(); answer.week[FRIDAY] = null; }
  return answer;
}
