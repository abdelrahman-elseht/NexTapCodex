// Covers "Stop orders" on the owner app's screens (apps/owner/order-stops/): the sheet's choices in both languages, the two
// requests a card can send, and where the card is placed. Which lines show: tests/unit/order-stops-card.test.ts.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { counterStopsSource } from "@/apps/owner/order-stops/sources";
import { StopForm } from "@/apps/owner/order-stops/stop-sheet";
import { helpDocs } from "@/apps/owner/help/topics/docs";
import { visibleDocs } from "@/apps/owner/help/visible";
import type { OrderStopType } from "@/apps/owner/order-stops/texts";

vi.mock("@/apps/shared/components/ui/sheet", () => ({ Sheet: () => null, SheetContent: () => null,
  SheetTitle: (props: { children: unknown }) => createElement("h2", null, props.children as string) }));

const form = (locale: "en" | "ar", types: OrderStopType[]) => renderToStaticMarkup(createElement(StopForm,
  { locale, types, timezone: "Africa/Cairo", booking: false, busy: false, error: "", onStop: () => undefined, onClose: () => undefined }));
const chosen = (html: string) => [...html.matchAll(/<input[^>]*checked=""[^>]*>/g)].map((match) => /value="([^"]+)"/.exec(match[0])![1]);
const submit = (html: string) => /<button[^>]*type="submit"[^>]*>(.*?)<\/button>/.exec(html)!;

describe("the Stop orders sheet", () => {
  it("leaves what stops empty when there is more than one type, so one tap cannot stop them all", () => {
    const html = form("en", ["dine_in", "delivery"]);
    expect(chosen(html)).toEqual(["30_minutes"]);
    expect(submit(html)[0]).toContain('disabled=""');
    expect(submit(html)[1]).toBe("Choose what to stop");
    for (const label of ["What stops?", "All orders", "On-site", "Delivery", "Until when?", "30 minutes", "Rest of today (until 4 AM Cairo time)", "Until I turn it on"]) expect(html).toContain(label);
    expect(html).not.toContain("Pickup");
    const arabic = form("ar", ["dine_in", "delivery", "pickup"]);
    for (const label of ["ما الذي تريد إيقافه؟", "كل الطلبات", "الطلب داخل المكان", "التوصيل", "الاستلام", "حتى متى؟", "30 دقيقة", "بقية اليوم (حتى الساعة 4 ص بتوقيت القاهرة)", "حتى أشغّلها"]) expect(arabic).toContain(label);
  });

  it("asks nothing about the type when the page offers one, and the button names it", () => {
    const html = form("ar", ["delivery"]);
    expect(html).not.toContain('name="stop-type"');
    expect(submit(html)[1]).toBe("إيقاف التوصيل");
    expect(submit(html)[0]).not.toContain('disabled=""');
  });
});

describe("the cashier phone's requests", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answering = (status: number, body: unknown) => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };

  it("reads with GET, changes with PUT, and goes back to sign-in when the session is gone", async () => {
    const out = vi.fn();
    const source = counterStopsSource("/c", out);
    const fetch = answering(200, { stops: {} });
    await source.read();
    await source.change({ action: "resume", type: "all" });
    expect(fetch.mock.calls.map((call) => { const [path, init] = call as unknown as [string, RequestInit]; return [path, init.method]; }))
      .toEqual([["/c/order-stops", "GET"], ["/c/order-stops", "PUT"]]);
    answering(401, { error: "cashier_sign_in_required" });
    await source.change({ action: "resume", type: "all" });
    expect(out).toHaveBeenCalledTimes(1);
  });

  it("tells a lost connection from a change made at the same moment", async () => {
    const source = counterStopsSource("/c", () => undefined);
    answering(409, { error: "order_stops_changed" });
    expect(await source.change({ action: "resume", type: "all" })).toEqual({ problem: "conflict" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await source.change({ action: "resume", type: "all" })).toEqual({ problem: "offline" });
  });
});

describe("where Stop orders is", () => {
  const read = (path: string) => readFileSync(`apps/owner/${path}`, "utf8");
  it("is near the top of Home for in-store pages, on Pager devices, and on a signed-in cashier's screen", () => {
    const overview = read("screens/overview.tsx");
    // docs/specs/ui-refactor/HOME_SCREEN.md: the switches follow today's card and come before the setup card and the tiles.
    expect(overview.indexOf("<OrderStopsCard ")).toBeGreaterThan(overview.indexOf("<HomeToday "));
    expect(overview.indexOf("<OrderStopsCard ")).toBeLessThan(overview.indexOf("<OnboardingHome "));
    expect(read("screens/pager-devices.tsx")).toContain("<OrderStopsCard ");
    // the cashier phone: only once someone signed in, on More, with a line on Orders while something is stopped
    expect(read("screens/counter/cashier-app.tsx")).toContain("const work = ready && state!.signedIn");
    expect(read("screens/counter/cashier-work.tsx")).toContain("<MorePage ");
    expect(read("screens/counter/more-page.tsx")).toContain("<OrderStopsCard ");
    expect(read("screens/counter/cashier-work.tsx")).toContain("<StatusLines ");
    expect(read("screens/counter/status-lines.tsx")).toContain('testId="orders-stopped"');
  });

  it("is in How to use, in both languages, for pages that take orders", () => {
    const shown = (store: boolean) => visibleDocs(helpDocs, { plan: null, store, role: "owner", loyaltyOn: null, delivery: null });
    const topic = shown(true).find((doc) => doc.id === "stop-orders")!;
    expect(topic.title).toEqual({ en: "Stop orders for a while", ar: "إيقاف الطلبات مؤقتًا" });
    for (const step of topic.steps) expect(step.title.ar).toMatch(/[\u0600-\u06FF]/);
    expect(shown(false).map((doc) => doc.id)).not.toContain("stop-orders");
  });
});
