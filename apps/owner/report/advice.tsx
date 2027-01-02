// Owns what the report page suggests: the Sales page's own suggestions (../order-history/advice/), each in the section it is
// about, the one to do first, and its button into the owner app. They cover weeks, never the day shown, and always say so. Orders
// waiting right now come before all of them.
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { adviceCopy } from "../order-history/advice/copy";
import { suggest } from "../order-history/advice/index";
import type { Advice } from "../order-history/advice/types";
import { TONE_TEXT } from "../order-history/change";
import { arabicNames } from "../order-history/sales";
import type { Locale } from "../order-history/sales-copy";
import { offerHash } from "../screens/live-editor/editors/offer-start";
import { digits, reportCopy, sums } from "./copy";
import type { View } from "./numbers";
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

const pageOf = (answer: ReportPageAnswer) => `/owner/businesses/${encodeURIComponent(answer.businessId)}/pages/${encodeURIComponent(answer.pageId)}`;
/** Where the button opens in the owner app: the same places as Sales "What to do" (../screens/sales.tsx). */
export function adviceLink(answer: ReportPageAnswer, advice: Advice): string {
  const page = pageOf(answer);
  if (advice.go === "offers") return `${page}/pages${offerHash(advice.start)}`;
  if (advice.go === "phones") return `${page}/pager-devices`;
  return `${page}/order-history#sales/${advice.go === "item" ? `item/${encodeURIComponent(advice.key)}` : `todo/${advice.go}`}`;
}

/** The one thing at the start of the page: orders waiting now, or else what to do first. */
export const topTodo = (view: View, todo: Todo): "pending" | Advice | null => view.pending.orders ? "pending" : todo.first;

export function Top({ answer, view, todo, locale }: { answer: ReportPageAnswer; view: View; todo: Todo; locale: Locale }) {
  const top = topTodo(view, todo), t = reportCopy[locale];
  if (!top) return null;
  if (top !== "pending") return <TodoBlock answer={answer} advice={top} currency={view.currency} locale={locale} first />;
  return (
    <section data-report-todo="pending" className="mb-4 rounded-xl bg-muted p-3">
      <Pending view={view} locale={locale} />
      <p className="mt-0.5 font-semibold text-pretty">{t.pendingTip}</p>
      <Press strong className="mt-2 w-full" onClick={() => openOwnerApp(`${pageOf(answer)}/order-history`)}>{t.pendingSee}</Press>
    </section>
  );
}

/** Orders nobody has answered yet, in red with a sign. Nothing when there are none. */
export function Pending({ view, locale }: { view: View; locale: Locale }) {
  const { orders, money } = view.pending;
  if (!orders) return null;
  const worth = Object.values(money).some((minor) => minor > 0) ? sums(money, view.currency, locale) : "";
  return <p data-report-pending className={`text-sm font-semibold ${TONE_TEXT.bad}`}><span aria-hidden="true">! </span>{reportCopy[locale].pending(orders, worth)}</p>;
}

/** Why, what to do about it, and one button. `first`: the page's main one, in one sentence. */
export function TodoBlock({ answer, advice, currency, locale, first = false }: { answer: ReportPageAnswer; advice: Advice; currency: string; locale: Locale; first?: boolean }) {
  const t = reportCopy[locale], { orders, money: worth } = answer.advice.waiting;
  const span = t.span[advice.id as keyof typeof t.span] ?? t.span.other;
  // the hours they came in are left to the Lost tab
  const line = first && advice.id === "waiting" ? adviceCopy[locale].waitingLine(orders, worth[currency] ? sums({ [currency]: worth[currency] }, currency, locale) : "") : advice.line;
  return (
    <section data-report-todo={advice.id} className={first ? "mb-4 rounded-xl bg-muted p-3" : "mt-4"}>
      <h3 className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">{first ? t.todoFirst : t.todo}</span> · {span}</h3>
      <p className="mt-0.5 text-sm">{digits(line)}</p>
      <p className="mt-0.5 font-semibold text-pretty">{advice.tip}</p>
      <Press strong={first} className="mt-2 w-full" onClick={() => openOwnerApp(adviceLink(answer, advice))}>{digits(advice.button)}</Press>
    </section>
  );
}
