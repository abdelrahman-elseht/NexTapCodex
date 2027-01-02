// Owns making the ideas of the report page once a night, for the reports a run has just sent (notice-run.ts): the reads behind the
// facts, one text-model call for a café and day, the check and the keeping. It starts after every due message of the run is sent,
// a few cafés at a time with a time limit, and whatever fails is one code in the log: no report ever waits for it or fails with it.
// The order book is not read again: the report's own read is used. No call when the day's ideas are kept already, when the models
// are off, or when nothing in the day is a problem or a chance. Two runs at once cost one extra call at most: the later one is kept.
// Excludes the facts, the request, the check and KV (report-idea-facts.ts, openrouter-report-ideas.ts, report-idea-check.ts, report-ideas-store.ts).
import type { Env } from "../env";
import { shiftDay } from "../domain/cafe-day";
import { orderTimes } from "../domain/late-lost-times";
import { getLateMinutes } from "../domain/late-order-settings";
import { dayIn, hourIn } from "../domain/order-book";
import { oldestKeptDay, type SavedOrder } from "../domain/order-records";
import { keptOrders } from "../domain/order-sales";
import { readPageAdvice } from "../domain/page-advice";
import { takeCall } from "./ai-limit";
import type { BotPerson } from "./links";
import { usageLogMeter } from "./model-config";
import { ModelUnavailableError } from "./models";
import { DEFAULT_TEXT_MODEL, openRouterEnabled } from "./openrouter";
import { chat } from "./openrouter-call";
import { IDEAS_LIMITS, ideasPrompt, ideasRequest } from "./openrouter-report-ideas";
import { checkIdeas } from "./report-idea-check";
import { factsOf, type Fact } from "./report-idea-facts";
import { keepIdeas, readIdeas } from "./report-ideas-store";
import { totals, type PageSales } from "./report-numbers";

/** What a sent report was made of. `rows`: the order book's history as the report read it. */
export type SentReport = { person: BotPerson; day: string; sales: PageSales; soldOut: ReadonlySet<string>; rows: SavedOrder[] };

const AT_ONCE = 4, TIMEOUT_MS = 45_000;
/** An offer is not suggested again for an item that had one in this many days. */
const AGAIN_DAYS = 7;
/** The owner app tells what is ordered together from this many confirmed orders. */
const TOGETHER_FROM = 100;

/** Null for a day with no confirmed and no lost order. */
async function readFacts(env: Env, { person, day, sales, soldOut, rows }: SentReport, recent: Parameters<typeof factsOf>[0]["recent"], now: Date): Promise<Fact[] | null> {
  const timeZone = person.timeZone || "Africa/Cairo", { today } = sales, book = { history: () => Promise.resolve(rows) };
  const [kept, minutes] = await Promise.all([keptOrders(env.DB, book, person.pageId, oldestKeptDay(today), (at) => dayIn(at, timeZone), today), getLateMinutes(env.DB, person.businessId)]);
  const times = orderTimes(kept, { today, minutes, hourOf: (at) => hourIn(at, timeZone) }).find((each) => each.day === day);
  const sum = totals(sales.days.filter((each) => each.day === day), today);
  if (!sum.orders && !sum.cancelled && !sum.unanswered) return null;
  const { confirmed, together } = await readPageAdvice(env.DB, book, person.pageId, { now: now.getTime(), kept });
  return factsOf({ sales, day, times, minutes, together: confirmed >= TOGETHER_FROM ? together : null, soldOut, recent });
}

async function makeIdeas(env: Env, report: SentReport, now: Date): Promise<void> {
  const { person: { businessId, pageId, timeZone }, day, sales } = report, kept = await readIdeas(env.LOOKUP_CACHE, pageId);
  if (Object.hasOwn(kept, day)) return;
  const recent = Object.entries(kept).filter(([each]) => each < day && each >= shiftDay(day, -AGAIN_DAYS)).flatMap(([, ideas]) => ideas);
  const facts = await readFacts(env, report, recent, now);
  if (!facts) return;
  if (!facts.some((fact) => fact.why)) return keepIdeas(env.LOOKUP_CACHE, pageId, day, []);
  const coming = day < sales.today ? "today" : "tomorrow", meter = usageLogMeter();
  meter.businessId = businessId;
  await takeCall({ db: env.DB, businessId, timeZone, now: () => now }, "text");
  const answer = await chat(env, env.OPENROUTER_TEXT_MODEL || DEFAULT_TEXT_MODEL, ideasPrompt(coming), [{ type: "text", text: ideasRequest(day, facts) }], meter, IDEAS_LIMITS, "bot.report_ideas");
  const checked = checkIdeas(answer, { facts, menu: sales.menu, coming });
  if (!checked) return failed("unreadable", businessId);
  if (checked.refused.length) console.log(JSON.stringify({ code: "report_ideas_refused", reasons: checked.refused, businessId }));
  await keepIdeas(env.LOOKUP_CACHE, pageId, day, checked.ideas);
}

const failed = (reason: string, businessId: string) => console.error(JSON.stringify({ code: "report_ideas_failed", reason, businessId }));

/** Never throws, and gives up on a café after `timeoutMs`. */
async function guarded(env: Env, report: SentReport, now: Date, timeoutMs: number): Promise<void> {
  const { businessId } = report.person;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = makeIdeas(env, report, now).catch((error: unknown) => failed(error instanceof ModelUnavailableError ? "model" : "not_made", businessId));
  const limit = new Promise<void>((resolve) => { timer = setTimeout(() => { failed("timeout", businessId); resolve(); }, timeoutMs); });
  await Promise.race([work, limit]);
  clearTimeout(timer);
}

export async function makeReportIdeas(env: Env, reports: readonly SentReport[], now: Date, timeoutMs = TIMEOUT_MS): Promise<void> {
  if (!openRouterEnabled(env)) return;
  for (let from = 0; from < reports.length; from += AT_ONCE) await Promise.all(reports.slice(from, from + AT_ONCE).map((report) => guarded(env, report, now, timeoutMs)));
}
