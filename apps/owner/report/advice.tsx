// Owns what the report page suggests: the Sales page's own suggestions (../order-history/advice/), each in the section it is
// about, the one to do first, and its button into the owner app. They cover weeks, never the day shown, and always say so.
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { suggest } from "../order-history/advice/index";
import type { Advice } from "../order-history/advice/types";
import { arabicNames } from "../order-history/sales";
import type { Locale } from "../order-history/sales-copy";
import { offerHash } from "../screens/live-editor/editors/offer-start";
import { digits, reportCopy } from "./copy";
import { Press } from "./press";
import { openOwnerApp } from "./telegram";

export type Section = "sales" | "lost" | "late" | "hours";
const SECTION: Record<string, Section> = { waiting: "lost", slow: "late", quiet: "hours", busy: "hours" };
const sectionOf = (advice: Advice): Section => SECTION[advice.id] ?? "sales";

export type Todo = { first: Advice | null; of: Record<Section, Advice | null> };

const DAY_MS = 86_400_000;
/** The biggest amount of each section, and to do first: the biggest among what goes wrong, or else among all. */
export function todoOf(answer: ReportPageAnswer, currency: string, locale: Locale): Todo {
  const { sales, advice } = answer;
  const arabic = new Map(sales.menu.map(([id, , ar]) => [id, ar]));
  const { list } = suggest({ advice, data: locale === "ar" ? arabicNames(sales) : sales, currency, locale, skipped: new Set(),
    age: sales.since ? Math.max(0, Math.round((Date.parse(`${sales.today}T00:00:00Z`) - Date.parse(`${sales.since}T00:00:00Z`)) / DAY_MS)) : 0,
    itemName: (item) => locale === "ar" && item.id ? arabic.get(item.id) ?? item.name : item.name });
  const of = (section: Section) => list.find((each) => sectionOf(each) === section) ?? null;
  return { first: list.find((each) => each.tone === "bad") ?? list[0] ?? null, of: { sales: of("sales"), lost: of("lost"), late: of("late"), hours: of("hours") } };
}

/** Where the button opens in the owner app: the same places as Sales "What to do" (../screens/sales.tsx). */
export function adviceLink(answer: ReportPageAnswer, advice: Advice): string {
  const page = `/owner/businesses/${encodeURIComponent(answer.businessId)}/pages/${encodeURIComponent(answer.pageId)}`;
  if (advice.go === "offers") return `${page}/pages${offerHash(advice.start)}`;
  if (advice.go === "phones") return `${page}/pager-devices`;
  return `${page}/order-history#sales/${advice.go === "item" ? `item/${encodeURIComponent(advice.key)}` : `todo/${advice.go}`}`;
}

/** Why, what to do about it, and one button. `first`: the page's main one. */
export function TodoBlock({ answer, advice, locale, first = false }: { answer: ReportPageAnswer; advice: Advice; locale: Locale; first?: boolean }) {
  const t = reportCopy[locale];
  const span = t.span[advice.id as keyof typeof t.span] ?? t.span.other;
  return (
    <section data-report-todo={advice.id} className={first ? "mt-4 rounded-xl bg-muted p-4" : "mt-4"}>
      <h3 className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">{first ? t.todoFirst : t.todo}</span> · {span}</h3>
      <p className="mt-1 text-sm">{digits(advice.line)}</p>
      <p className={`mt-1 font-semibold ${first ? "text-lg leading-snug" : ""}`}>{advice.tip}</p>
      <Press strong={first} className="mt-3 w-full" onClick={() => openOwnerApp(adviceLink(answer, advice))}>{digits(advice.button)}</Press>
    </section>
  );
}
