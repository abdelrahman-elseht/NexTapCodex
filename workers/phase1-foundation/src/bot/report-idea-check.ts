// Owns which of the model's ideas the report may show. An idea passes only when its facts exist and hold a problem or a chance
// that its action answers, and its two sentences say nothing of their own: the hours of one of those facts, the items those facts
// name, no money, no day at all (the owner may open the page days later), clean modern standard Arabic and plain English, both the same. The area, the items of the action
// and the "why" come from the facts, never from the model. Pure. Excludes the facts (report-idea-facts.ts) and the call (openrouter-report-ideas.ts).
import { arabicCopyProblem } from "../domain/arabic-copy";
import type { ReportArea, ReportIdea } from "../domain/report-page";
import { normaliseName } from "./item-search";
import { westernDigits } from "./numbers";
import type { Fact, FactItem, IdeaAction } from "./report-idea-facts";
import { hour12, type Span } from "./report-idea-words";

export const MAX_IDEAS = 3, MAX_WORDS = 14, MAX_LENGTH = 120;
const MAX_FACTS = 6;

/** `menu`: every item's id and names, so an item that no fact names is seen. */
export type CheckContext = { facts: readonly Fact[]; menu: ReadonlyArray<readonly [id: string, en: string, ar: string, ...rest: unknown[]]> };
export type Checked = { ideas: ReportIdea[]; /** Why each of the others was refused, as a code. */ refused: string[] };

type Language = "en" | "ar";
type Token = { from: number; to: number; word: string };
class Refused extends Error {}
const refuse = (code: string): never => { throw new Refused(code); };

const words = (list: string) => new Set(list.trim().split(/\s+/));
const PREFIXES = ["", "و", "ف", "ب", "ل", "ك", "ال", "وال", "فال", "بال", "وبال", "كال", "لل", "ولل", "ول", "وب"];
/** An Arabic word with each way its small words may be joined to it taken off: "للكوكيز" is also "كوكيز". */
const bare = (word: string, language: Language): string[] => language === "en" ? [word]
  : PREFIXES.flatMap((prefix) => word.startsWith(prefix) && word.length - prefix.length >= 2 ? [word.slice(prefix.length)] : []);

/** For a list of words: "ك" is left on, or "كمية" (a quantity) would read as "مية" (a hundred). */
const joined = (word: string, language: Language) => word.startsWith("ك") ? [word] : bare(word, language);

const MONEY = { en: words("egp le pound pounds piastre piastres dollar dollars usd euro euros sar aed money percent pct half free double triple"),
  ar: words("جنيه جنيها جنيهات قرش قروش دولار ريال دينار درهم يورو مال ميه مايه مجان مجانا مجاني مجانيه نصف ربع ضعف") };
/** Days, by name or "today", and lengths of time: an idea is shown on later days too, and no fact has them. */
const DAYS = { en: words("today tonight tomorrow yesterday sunday monday tuesday wednesday thursday friday saturday sundays mondays tuesdays wednesdays thursdays fridays saturdays day days daily week weeks weekly weekend weekends month months monthly year"),
  ar: words("اليوم الليله غد غدا امس الاحد الاثنين الثلاثاء الاربعاء الخميس الجمعه السبت يوم يوما يومين يوميا ايام الايام اسبوع اسبوعا الاسبوع اسبوعيا اسابيع شهر شهرا الشهر شهريا سنه السنه عام") };
/** Numbers are written as digits, so they can be compared. "One" and "second" are also plain words. */
const NUMBER_WORDS = { en: words("two three four five six seven eight nine ten eleven twelve fifteen twenty thirty third fourth twice dozen"),
  ar: words("اثنان اثنين اثنتين ثلاث ثلاثه اربع اربعه خمس خمسه ست سته سبع سبعه ثمان ثماني ثمانيه تسع تسعه عشر عشره عشرين ثلاثين ثالثه رابعه خامسه سادسه سابعه ثامنه تاسعه عاشره حاديه") };
const DIALECT = words(`خلي خليك خليه خليها موبايل موبايلك النهارده انهارده بكره اوردر اوردرات ده دي دول عشان علشان عايز عاوز حاجه حاجات حته بتاع بتاعه لسه ازاي ايه اللي دلوقتي دلوقت تاني
  تانيه كمان بس مش مفيش زود ظبط شوف حط هات كده برضه برضو الضهر العصريه بالليل اتاكد فلوس`);

const at = (test: (hour: number) => boolean) => test;
const night = at((hour) => hour >= 17 || hour < 5), morning = at((hour) => hour < 12 || hour === 24), afternoon = at((hour) => hour >= 12 && hour <= 18), later = at((hour) => hour >= 12);
/** The words for a part of the day, and the hours each may be said of. */
const PARTS: Record<Language, Record<string, (hour: number) => boolean>> = {
  en: { am: morning, morning, pm: later, noon: at((hour) => hour === 12), midday: at((hour) => hour >= 11 && hour <= 14), lunch: at((hour) => hour >= 11 && hour <= 16), afternoon, evening: at((hour) => hour >= 16), night, midnight: at((hour) => hour === 24 || hour === 0) },
  ar: { صباحا: morning, صباح: morning, فجرا: at((hour) => hour < 7), ظهرا: afternoon, ظهر: afternoon, عصرا: afternoon, عصر: afternoon, مساء: later, ليلا: night, ليل: night, منتصف: at((hour) => hour === 24 || hour === 0) },
};
/** What the button does is what the sentence must be about. */
const ABOUT: Record<Language, Partial<Record<IdeaAction, RegExp>>> = { en: { add_phone: /\b(?:phones?|devices?)\b/, offer: /\b(?:offers?|deals?)\b/ }, ar: { add_phone: /هاتف|هواتف|جهاز|اجهزه/, offer: /عرض|عروض/ } };
/** What to look at on an item: an idea about one says exactly one of them, or the owner does not know where to start. */
const PARTS_OF_ITEM: Record<Language, Record<string, RegExp>> = { en: { photo: /^(?:photo|picture|image)s?$/, price: /^(?:price|pricing)s?$/, description: /^(?:description|text|wording)s?$/ }, ar: { photo: /صور/, price: /سعر|اسعار/, description: /وصف/ } };

const tokensOf = (text: string): Token[] => [...text.matchAll(/[\p{L}\p{N}\p{M}\u0640]+/gu)].flatMap((found) => {
  const word = normaliseName(found[0]);
  return word ? [{ from: found.index, to: found.index + found[0].length, word }] : [];
});

/** Where an item's name is, in the text's own words. An English name may be plural. */
function places(tokens: readonly Token[], name: string, language: Language): Array<[from: number, to: number]> {
  const parts = tokensOf(westernDigits(name)).map((token) => token.word), found: Array<[number, number]> = [];
  const same = (said: string, part: string) => said === part || (language === "en" ? said === `${part}s` || said === `${part}es` : bare(said, "ar").some((each) => bare(part, "ar").includes(each)));
  if (parts.length) for (let start = 0; start + parts.length <= tokens.length; start += 1) if (parts.every((part, index) => same(tokens[start + index]!.word, part))) found.push([tokens[start]!.from, tokens[start + parts.length - 1]!.to]);
  return found;
}

/** An item's name as the menu has it, with the small word that was joined to it: "القهوة تركي" is "قهوة تركي" and "بالكوكيز" is "بكوكيز". */
function asListed(said: string, name: string): string {
  const word = tokensOf(said)[0]!.word, first = tokensOf(westernDigits(name))[0]!.word;
  const prefix = PREFIXES.find((each) => word === each + first) ?? "";
  return prefix.replace(/ال$/, "").replace(/لل$/, "ل") + name;
}

type Read = { text: string; items: Set<string>; hours: number[]; span: Span | null; look: string };

/** One sentence, read down to what it says; throws on anything that the facts do not hold. */
function readSentence(value: unknown, language: Language, action: IdeaAction, facts: readonly Fact[], { menu }: CheckContext): Read {
  if (typeof value !== "string") return refuse("no_text");
  const text = value.replace(/[٠-٩۰-۹]/g, westernDigits).replace(/\s+/g, " ").trim().replace(/\.$/, "");
  if (!text || text.length > MAX_LENGTH || text.split(" ").length > MAX_WORDS) refuse("length");
  const items = new Set<string>(), names = facts.flatMap((fact) => fact.items).sort((a, b) => b[language].length - a[language].length);
  // the names are blanked out in `rest`, place for place, so what is left is the model's own words
  const edits: Array<[from: number, to: number, name: string]> = [];
  let rest = text;
  for (const item of names) for (const [from, to] of places(tokensOf(rest), item[language], language)) {
    items.add(item.id);
    if (language === "ar") edits.push([from, to, asListed(text.slice(from, to), item.ar)]);
    rest = rest.slice(0, from) + " ".repeat(to - from) + rest.slice(to);
  }
  const listed = edits.sort((a, b) => b[0] - a[0]).reduce((all, [from, to, name]) => all.slice(0, from) + name + all.slice(to), text);

  rest = rest.replace(/\b([ap])\.m\b\.?/gi, "$1m").replace(/(\d)(?=[ap]m\b)/gi, "$1 ");
  if (!(language === "en" ? /^[A-Za-z0-9 ,'’-]*$/ : /^[\p{Script=Arabic}\p{M}0-9 ،,\u0640-]*$/u).test(rest)) refuse("characters");
  if (language === "ar" && arabicCopyProblem(rest)) refuse("arabic");
  const tokens = tokensOf(rest), said = tokens.map((token) => token.word), has = (list: ReadonlySet<string>) => said.some((word) => joined(word, language).some((each) => list.has(each)));
  if (menu.some(([, en, ar]) => { const name = language === "en" ? en : ar; return normaliseName(name).length > 2 && places(tokens, name, language).length > 0; })) refuse("other_item");
  // a name of its own: English writes one with a capital
  if (language === "en" && [...rest.matchAll(/[A-Za-z][A-Za-z'’-]*/g)].some((word) => word.index > 0 && /^[A-Z]/.test(word[0]) && !/^[AP]M$/.test(word[0]))) refuse("new_name");
  if (has(MONEY[language])) refuse("money");
  if (has(DAYS[language])) refuse("day");
  if (said.some((word, index) => NUMBER_WORDS[language].has(word) && !(word === "two" && /^(?:phone|device)s$/.test(said[index + 1] ?? "")) || (language === "ar" && joined(word, "ar").some((each) => NUMBER_WORDS.ar.has(each))))) refuse("number");
  if (language === "ar" && has(DIALECT)) refuse("dialect");
  if (!(ABOUT[language][action]?.test(normaliseName(text)) ?? true)) refuse("not_the_action");
  const look = Object.entries(PARTS_OF_ITEM[language]).filter(([, part]) => said.some((word) => part.test(word))).map(([name]) => name).join();
  if (action === "item" && (!look || look.includes(","))) refuse("vague");

  const numbers = said.filter((word) => /\d/.test(word)), hours = numbers.map(Number);
  if (numbers.length > 2 || hours.some(Number.isNaN)) refuse("number");
  const spans = facts.flatMap((fact) => fact.span ?? []);
  const span = hours.length ? spans.find((each) => hours[0] === hour12(each.from) && (hours.length === 1 || hours[1] === hour12(each.to))) ?? refuse("number") : null;
  said.forEach((word, index) => {
    const fits = [word, ...bare(word, language)].map((each) => PARTS[language][each]).find(Boolean);
    if (!fits) return;
    const before = numbers.length && /^\d+$/.test(said[index - 1] ?? "") ? said.slice(0, index).filter((each) => /^\d+$/.test(each)).length : 0;
    const may = !span ? [] : before === 1 ? [span.from] : before === 2 ? [span.to] : [span.from, span.to];
    if (!may.some(fits)) refuse("time_of_day");
  });
  return { text: `${listed}.`, items, hours, span, look };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((each) => b.has(each));

function checkOne(raw: unknown, context: CheckContext): ReportIdea {
  if (!isRecord(raw)) return refuse("shape");
  const ids = raw.facts;
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_FACTS) return refuse("facts");
  if (ids.some((id) => !context.facts.some((fact) => fact.id === id))) refuse("facts");
  const named = context.facts.filter((fact) => ids.includes(fact.id)), open = named.filter((fact) => fact.why);
  // a busy hour or good sales alone are nothing to act on
  if (!open.length) refuse("no_problem");
  const action = (["add_phone", "offer", "item", "none"] as const).find((each) => each === raw.action) ?? refuse("action");
  const able = open.filter((fact) => fact.actions.includes(action));
  if (!able.length) refuse("action");
  const en = readSentence(raw.do_en, "en", action, able, context), ar = readSentence(raw.do_ar, "ar", action, able, context);
  if (en.hours.join() !== ar.hours.join() || (action === "item" && en.look !== ar.look) || !sameSet(en.items, ar.items)) refuse("not_the_same");

  // what the sentences are really about: the facts whose hours or items they say. Two items that go together are said together.
  const used = able.filter((fact) => (fact.span && en.span && fact.span.from === en.span.from && fact.span.to === en.span.to)
    || (fact.items.length > 0 && (fact.kind === "together" ? fact.items.every((item) => en.items.has(item.id)) : fact.items.some((item) => en.items.has(item.id)))));
  if (!used.length) refuse("no_subject");
  const items: FactItem[] = [...new Map(used.flatMap((fact) => fact.items).filter((item) => en.items.has(item.id)).map((item) => [item.id, item])).values()];
  if (items.length !== en.items.size || items.length > 2 || (action === "item" && items.length !== 1)) refuse("items");
  // late and lost orders explain each other: a second phone answers both
  const told = (action === "add_phone" ? able : used).slice(0, 2);
  return { area: told[0]!.area, en: en.text, ar: ar.text, why: { en: told.map((fact) => fact.why!.en).join(" "), ar: told.map((fact) => fact.why!.ar).join(" ") },
    action: action === "offer" ? { kind: action, items: items.map((item) => item.id) } : action === "item" ? { kind: action, id: items[0]!.id } : { kind: action } };
}

/** The ideas to show, at most one for an area and none with an action already taken; null when the answer is not in the asked shape. */
export function checkIdeas(answer: unknown, context: CheckContext): Checked | null {
  if (!isRecord(answer) || !Array.isArray(answer.ideas)) return null;
  const ideas: ReportIdea[] = [], refused: string[] = [], areas = new Set<ReportArea>(), actions = new Set<IdeaAction>();
  for (const raw of answer.ideas.slice(0, MAX_IDEAS)) {
    try {
      const idea = checkOne(raw, context);
      if (areas.has(idea.area) || actions.has(idea.action.kind)) refuse("twice");
      areas.add(idea.area); actions.add(idea.action.kind);
      ideas.push(idea);
    } catch (error) { if (!(error instanceof Refused)) throw error; refused.push(error.message); }
  }
  return { ideas, refused };
}
