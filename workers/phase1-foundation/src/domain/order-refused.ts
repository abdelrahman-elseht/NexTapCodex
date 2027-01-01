// Owns the words of an order that was not sent because of its lines (429 not_orderable, which every published guest page shows as they are,
// keeping the cart): sold out, outside its menu time, or with no line that can be taken. Excludes which line has which problem
// (order-pricing.ts, menu-times.ts), changed prices, and the closed and stopped answers (order-closed.ts, order-later.ts).
import type { MenuMoment } from "./menu-times";
import type { PricedLine } from "./order-pricing";

type Language = "en" | "ar";
type RefusedLine = Omit<PricedLine, "problem"> & { problem?: PricedLine["problem"] | "not_on_menu" };

/** "Sold out: ..." for the lines that ran out, each named as the guest's own cart sent it (so in the guest's language);
 * null when none did. `lines` and `items` are in the same order. */
export function soldOutWords(lines: readonly RefusedLine[], items: ReadonlyArray<{ name: string }>, language: Language): string | null {
  const names = [...new Set(lines.flatMap((line, at) => line.problem !== "sold_out" ? []
    : [line.soldChoice ? `${items[at]!.name} (${line.soldChoice})` : items[at]!.name]))];
  if (!names.length) return null;
  if (language === "ar") return `نفد: ${names.join("، ")}. احذف ما نفد من طلبك ثم أرسله مرة أخرى.`;
  return `Sold out: ${names.join(", ")}. Remove ${names.length > 1 ? "them" : "it"} from your order, then send it again.`;
}

/** Why an order with no line that can be taken was not sent, in the guest page's language. */
export function notOrderable(line: { name: string; problem?: string }, language: Language): string {
  if (line.problem === "option") return language === "ar" ? `لم يُرسل الطلب. اختيارات «${line.name}» تغيّرت: حدّث الصفحة، ثم احذفه وأضفه من جديد، أو اسأل فريق العمل.`
    : `Not sent. The choices for ${line.name} need picking again: reload the page, remove it and add it again, or ask the staff.`;
  return language === "ar" ? `لم يُرسل الطلب. «${line.name}» غير متاح الآن، احذفه من طلبك.` : `Not sent. ${line.name} is not available now. Remove it from your order.`;
}

/** The moment an order's menu times are judged at: the later time it is booked for (`due`, a time order-later.ts takes and staff see), else now. */
export const menuMoment = (due: number | null | undefined, now: number): MenuMoment => due ? { at: due, late: false } : { at: now, late: true };

const DAY = 86_400_000;
/** A café time as the guest reads it: "at 8:00 AM", "tomorrow at 8:00 AM", "Thursday at 8:00 AM", "March 1 at 8:00 AM". */
function whenWords(wall: string, now: number, timeZone: string, language: Language): string {
  const ar = language === "ar", day = Date.parse(wall.slice(0, 10)), hour = Number(wall.slice(11, 13));
  const time = `${hour % 12 || 12}:${wall.slice(14)} ${hour < 12 ? (ar ? "ص" : "AM") : ar ? "م" : "PM"}`;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const ahead = Math.round((day - Date.parse(today)) / DAY);
  if (ahead <= 0) return ar ? `الساعة ${time}` : `at ${time}`;
  const date = ahead === 1 ? (ar ? "غدًا" : "tomorrow") : new Intl.DateTimeFormat(ar ? "ar-EG-u-nu-latn" : "en-US", { timeZone: "UTC", ...(ahead < 7 ? { weekday: "long" } : { month: "long", day: "numeric" }) }).format(day);
  return ar ? `${date} الساعة ${time}` : `${date} at ${time}`;
}

/** The 429 body of an order with items outside their menu time, or null when it has none: each item, its time and when it is next on;
 * for an all day item (`only`) the special menu that is on in its place, and when the item is back. Any sold out line is said first. */
export function offTimeRefusal(lines: readonly RefusedLine[], items: ReadonlyArray<{ name: string }>, input: { language: Language; now: number; timeZone: string; moment: MenuMoment }) {
  const { language, moment } = input, ar = language === "ar";
  const off = lines.flatMap((line, at) => line.problem !== "off_time" || !line.offTime ? [] : [{ name: items[at]!.name, ...(line.soldChoice ? { choice: line.soldChoice } : {}),
    time: line.offTime.name[language]?.trim() || line.offTime.name.en || line.offTime.name.ar || "", next: line.offTime.next, ...(line.offTime.only ? { only: true } : {}) }]);
  if (!off.length) return null;
  const said = [...new Set(off.map(({ name, choice, time, next, only }) => {
    const when = next === null ? "" : `${only ? (ar ? "، يعود" : ", back") : ar ? "، يبدأ" : ", starts"} ${whenWords(next, input.now, input.timeZone, language)}`;
    return `${choice ? `${name}, ${choice}` : name} (${time}${only ? (ar ? " فقط" : " only") : ""}${when})`;
  }))];
  const many = said.length > 1;
  const words = ar ? `${moment.late ? "غير متاح الآن" : "غير متاح في الوقت الذي اخترته"}: ${said.join("، ")}. ${many ? "احذفها من طلبك ثم أرسله مرة أخرى." : "احذفه من طلبك ثم أرسله مرة أخرى."}`
    : `Not served ${moment.late ? "now" : "at the time you chose"}: ${said.join(", ")}. Remove ${many ? "them" : "it"} from your order, then send it again.`;
  const soldOut = soldOutWords(lines, items, language);
  return { error: "not_orderable" as const, reason: "off_time" as const, message: soldOut ? `${soldOut} ${words}` : words, off };
}
