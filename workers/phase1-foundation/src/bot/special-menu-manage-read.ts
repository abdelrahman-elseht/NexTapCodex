// Owns reading a wish about the special menus there are, with patterns only: to see them, end one, use one again, change one or delete one;
// which one the words name; and, for a change, its new hours, dates or days. `known`: every word is understood, which needs no model. Pure.
// Excludes making one (special-menu-read.ts) and what is then asked (special-menu-manage.ts).
import type { MenuTime } from "../domain/menu-times";
import { shiftDay } from "../domain/order-records";
import { normaliseName } from "./item-search";
import { COUNTS } from "./number-words";
import type { SpecialDraft } from "./special-menu-draft";
import { ABOUT, MENU, plainDates, readHours, readSpecial, readTimes, word } from "./special-menu-read";

export type MenusWish = "see" | "end" | "again" | "change" | "delete";
const LONGER = "زود|زودي|زودلي|مد|كمل|extend", SHORTER = "قصر|قلل|نقص|shorten";
const WISHES: ReadonlyArray<[MenusWish, string]> = [["delete", ABOUT.delete], ["again", "شغل|شغلي|شغللي|رجع|رجعي|رجعلي|استخدم|فعل|use|reuse"], ["end", ABOUT.end],
  ["change", `${ABOUT.change}|خلي|خليلي|${LONGER}|${SHORTER}`], ["see", ABOUT.see]];
/** Questions that name no menu, or only a week: the whole message. */
const WHOLE = /^ (?:(?:مين|ايه|انهي)(?: اللي)? شغال(?: (?:النهارده|انهارده|دلوقتي))?|(?:ال)?(?:منيو|منيوهات|مينيو)(?: بتاع| بتاعه)? (?:ال)?اسبوع(?: (?:ده|الجاي|اللي جاي))?|(?:ال)?منيوهات(?: (?:ال)?خاصه)?(?: (?:اللي )?عند(?:ي|نا))?|(?:the )?menus?(?: (?:for|of))? (?:this|next) week|(?:my |our )?special menus|who is on today) $/;
const FILLER = word("عندي|عندنا|اللي|شغال|شغاله|شغالين|هي|هو|مين|انهي|دلوقتي|خالص|خلاص|هيشتغل|بيشتغل|يشتغل|هيبدا|بيبدا|يبدا|بتاعي|بتوعي|على|علي|خاصه|الخاصه|runs?|running|is|are|do|does|have|there|now|again|will|start|starts|it|that", "g");
const FIELDS: ReadonlyArray<[string, RegExp]> = [["name", word("اسم|name")], ["items", word("(?:ال)?(?:اصناف|صنف)|items?")], ["hours", word("(?:ال)?(?:ساعات|ساعه|مواعيد|معاد)|hours?")], ["when", word("(?:ال)?(?:ايام|تاريخ|تواريخ)|dates?")]];
const DAYS = new RegExp(`(?<= )(?:(يومين|two days)|(اسبوعين|two weeks)|(?:(\\d{1,2}|${Object.keys(COUNTS).join("|")}) )?(?:(ايام|يوم|days?)|(اسبوع|week)))(?= )`);
const LAST = word("لحد|لغايه|until|till");

const clean = (text: string, patterns: readonly RegExp[]) => patterns.reduce((rest, pattern) => rest.replace(new RegExp(pattern.source, "g"), " "), text);

/** What it wants with the menus; null when it is not about one. */
export function readMenusWish(text: string, today: string): MenusWish | null {
  const plain = plainDates(text);
  if (WHOLE.test(plain)) return "see";
  const wish = WISHES.find(([, verbs]) => word(verbs).test(plain))?.[0], { occasion } = readSpecial(text, today).when;
  if (!wish) return null;
  // "زود يومين على رمضان" names a menu by its occasion; a week day alone may be about the opening hours or an offer
  return MENU.test(plain) || (wish === "change" && occasion && occasion !== "days" && occasion !== "dates") ? wish : null;
}

/** The words a name is known by: without "menu" and "the". */
const bare = (token: string) => token.replace(/^و?(?:لل|[بل]?ال)(?=\p{L}{2})/u, "");
const wordsOf = (text: string) => clean(` ${normaliseName(text)} `, [MENU]).trim().split(/\s+/).filter(Boolean);

/** The menus the message names: by all the words of a name, else by its occasion or its week days. `rest`: the message without those words and
 *  the wish's own. `named`: it names one, there or not. */
export function readWhichMenus(text: string, times: readonly MenuTime[], today: string): { found: MenuTime[]; named: boolean; known: boolean; rest: string } {
  const plain = plainDates(text), said = clean(plain, [...WISHES.map(([, verbs]) => word(verbs)), FILLER]), tokens = said.trim().split(/\s+/);
  const byName = times.flatMap((time) => Object.values(time.name).flatMap((name) => { const own = wordsOf(name).map(bare); return own.length && own.every((token) => tokens.some((one) => bare(one) === token)) ? [{ time, own }] : []; }));
  // "ramadan" alone is not meant where the last ten days of it are
  const named = byName.filter(({ own }) => !byName.some((other) => other.own.length > own.length && own.every((token) => other.own.includes(token))));
  const { when } = readSpecial(said, today), special = when.occasion && when.occasion !== "days" && when.occasion !== "dates" ? when.occasion : null;
  const alike = (time: MenuTime) => Object.values(time.name).some((name) => { const { occasion } = readSpecial(name, today).when; return occasion === special || (special === "eid" && (occasion === "fitr" || occasion === "adha")); });
  const chosen = [...new Set(named.map(({ time }) => time))], exact = special ? chosen.filter(alike) : [];
  const found = exact.length ? exact : chosen.length ? chosen : special ? times.filter(alike) : when.days ? times.filter((time) => time.days?.join() === when.days!.join()) : [];
  const own = new Set(named.flatMap((one) => one.own)), rest = named.length ? ` ${tokens.filter((token) => !own.has(bare(token))).join(" ")} ` : said;
  return { found, named: Boolean(special || when.days || named.length), known: readSpecial(rest, today).strict || WHOLE.test(plain), rest };
}

export interface MenuChange { draft: SpecialDraft; /** The step to open, when the words say what but not to what. */ edit?: string; known: boolean }
/** The menu's answers with the change the words ask for. `opens`: where a whole day starts and ends. */
export function readMenuChange(text: string, rest: string, draft: SpecialDraft, today: string, opens: number): MenuChange {
  const plain = plainDates(text), { when, strict, badDates } = readSpecial(rest, today), field = FIELDS.find(([, pattern]) => pattern.test(plain))?.[0], { hours: was = [opens, opens], from, to } = draft;
  if (badDates) return { draft, edit: "when", known: true };
  const by = DAYS.exec(rest), longer = word(LONGER).test(plain), shorter = word(SHORTER).test(plain);
  if (by && !when.days && (longer || shorter)) {
    const count = by[1] ? 2 : by[2] ? 14 : (COUNTS[by[3] ?? ""] ?? Number(by[3] ?? 1)) * (by[5] ? 7 : 1), last = to && shiftDay(to, shorter ? -count : count);
    const known = readSpecial(rest.replace(DAYS, " "), today).strict;
    return last && last >= (from && from > today ? from : today) ? { draft: { ...draft, to: last }, known } : { draft, edit: "when", known };
  }
  if (when.from) return { draft: { ...draft, ...(when.from === when.to && LAST.test(plain) ? { to: when.to } : { from: when.from, to: when.to }), occasion: draft.occasion === "days" ? "dates" : draft.occasion, weekly: undefined, ...(when.days ? { days: when.days } : {}) }, known: strict };
  const both = readHours(rest), { minutes, rest: words } = readTimes(rest), known = readSpecial(clean(words, FIELDS.map(([, pattern]) => pattern)), today).strict;
  const hours = (pair: SpecialDraft["hours"]): MenuChange => ({ draft: { ...draft, hours: pair, base: { ...draft.base!, moreHours: undefined, ...(pair ? {} : { allDay: true as const }) } }, known });
  if (both === "day") return hours(undefined);
  if (both) return hours(both);
  if (minutes.length) {
    const one = minutes.length === 1 ? minutes[0] : null, pair: [number, number] | null = one === null || one === undefined ? null : LAST.test(plain) ? [was[0], one] : [one, was[1]];
    return pair && pair[0] !== pair[1] && !draft.base?.moreHours ? hours(pair) : { draft, edit: "hours", known };
  }
  if (!field && when.days && draft.weekly) return { draft: { ...draft, days: when.days }, known };
  return { draft, ...(field ? { edit: field } : {}), known };
}

/** The day a question is about; null for the whole schedule. */
export function readAskedDay(text: string, date: string): string | null {
  const { when } = readSpecial(clean(plainDates(text), [word(ABOUT.see), FILLER]), date);
  if (when.from && when.from === when.to) return when.from;
  return when.days?.length === 1 ? Array.from({ length: 7 }, (_, at) => shiftDay(date, at)).find((day) => new Date(day).getUTCDay() === when.days![0])! : null;
}
/** It asks when a menu runs, not what runs on a day. */
export const asksWhen = (text: string): boolean => word("امتي|when").test(plainDates(text));
