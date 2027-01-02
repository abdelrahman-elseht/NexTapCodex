// Owns POST /telegram/report: the figures of the report page opened inside Telegram. Who asks comes only from Telegram's
// signed launch data (bot/init-data.ts), then the same link, plan and `page:edit` check as a message the bot sends
// (bot/notice-send.ts). No cookie, no session and nothing in the address. Every refusal is the same plain 403, except a
// signed launch that is too old (401) and a page that takes no orders (409). The launch data is never logged, and the answer is never cached. Excludes the figures (bot/report-page.ts).
import { Hono, type Context } from "hono";
import type { AppVariables, Env } from "../env";
import { checkInitData } from "../bot/init-data";
import { allowedBotPerson } from "../bot/notice-send";
import { readReportPage } from "../bot/report-page";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

/** The launch data (4 KB at most) in its JSON. */
const BODY_MAX_BYTES = 6_144;
const refused = (context: Context<App>) => context.json({ error: "forbidden" }, 403);

/** The `initData` of `{ initData }`; null when it is not that. The length is checked before the body is read. */
async function readBody(context: Context<App>): Promise<string | null> {
  const length = Number(context.req.header("content-length"));
  if (!(length > 0 && length <= BODY_MAX_BYTES)) return null;
  const text = await context.req.text();
  if (text.length > BODY_MAX_BYTES) return null;
  let body: { initData?: unknown } | null;
  try { body = JSON.parse(text) as typeof body; } catch { return null; }
  return typeof body?.initData === "string" ? body.initData : null;
}

router.post("/telegram/report", async (context) => {
  context.header("cache-control", "no-store");
  const token = context.env.TELEGRAM_BOT_TOKEN, initData = token ? await readBody(context) : null;
  if (!token || !initData) return refused(context);
  const now = new Date(), launch = await checkInitData(initData, token, now);
  if (!launch) return refused(context);
  if ("expired" in launch) return context.json({ error: "launch_expired" }, 401);
  const { userId } = launch;
  // by the signed person, before any database read
  const limiter = context.env.PAGER_IP_LIMITER;
  if (limiter && !(await limiter.limit({ key: `tgreport:${userId}` })).success) return context.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "retry-after": "60" });
  const person = await allowedBotPerson(context.env.DB, userId);
  if (!person) return refused(context);
  const report = await readReportPage(context.env, person, now);
  return report ? context.json(report) : context.json({ error: "not_operating" }, 409);
});

export default router;
