// Owns the report page's one request, and what each refusal means. In dev it answers from the example café instead
// (tests/fixtures/report-page-cafe.ts), and ?state= shows each state; neither is in the built page.
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { launchData } from "./telegram";

/** `offline`: no internet, so nothing was asked. `failed`: our side did not answer. `expired`: Telegram's proof of who opened the page is too old. `denied`: not connected to a café, or no permission. `closed`:
 *  the page takes no orders. `busy`: too many reads in a minute. `outside`: not opened from Telegram, so nobody to answer. */
export type Refusal = "offline" | "failed" | "expired" | "denied" | "closed" | "busy" | "outside";
const MEANS: Record<number, Refusal> = { 401: "expired", 403: "denied", 409: "closed", 429: "busy" };
export type Loaded = { answer: ReportPageAnswer } | { refused: Refusal };

const TIMEOUT_MS = 20_000;

export async function readReport(): Promise<Loaded> {
  if (import.meta.env.DEV) {
    const state = new URLSearchParams(window.location.search).get("state");
    if (state === "loading") return new Promise(() => undefined);
    if (state && ["offline", "failed", "expired", "denied", "closed", "busy", "outside"].includes(state)) return { refused: state as Refusal };
    return { answer: (await import("../../../tests/fixtures/report-page-cafe")).reportPageCafe(state ?? "") };
  }
  const initData = launchData();
  if (!initData) return { refused: "outside" };
  if (!navigator.onLine) return { refused: "offline" };
  try {
    const response = await fetch("/telegram/report", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ initData }), signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok) return { answer: await response.json() as ReportPageAnswer };
    return { refused: MEANS[response.status] ?? "failed" };
  } catch (error) {
    // a request that never got through is a TypeError; one that took too long, or an answer that is not ours, is not
    return { refused: error instanceof TypeError || !navigator.onLine ? "offline" : "failed" };
  }
}
