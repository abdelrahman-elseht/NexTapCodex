// Owns the public tap counter endpoint: POST /api/taps takes one guest page's tap summary (domain/taps.ts) and writes it to
// Analytics Engine. No D1, no cookie, no visitor data. Always answers 204, so a page learns nothing from it.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { parseTapSummary, writeTapSummary } from "../domain/taps";

const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

router.post("/api/taps", async (context) => {
  // sendBeacon always sends a length; a body without one, or over 4 KB, is not read.
  const length = Number(context.req.header("content-length"));
  if (length > 0 && length <= 4096) {
    const summary = parseTapSummary(await context.req.text());
    if (summary && context.env.TAPS) writeTapSummary(context.env.TAPS, summary);
  }
  return context.body(null, 204, { "cache-control": "no-store" });
});

export default router;
