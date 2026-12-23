// Cancelling a live schedule takes it off the published page at once; empty announcements and dateless overrides are refused.
import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Cancel Studio", businessName: "Cancel Studio",
  logo: { src: "logo.svg", alt: "Cancel Studio" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic cancel test" }, gallery: [], socialLinks: [],
  openingHours: [{ day: "Monday", hours: "10:30–20:30" }],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Cancel Studio" },
};
const root = "/admin/businesses/cancel-business/pages/cancel-page";

describe("schedule cancel and save rules", () => {
  let runtime: Miniflare | undefined;
  afterEach(async () => runtime?.dispose());

  it("republishes the page without a cancelled live schedule and refuses empty drafts", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "cancel-republish" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await runtime.getD1Database("DB");
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    const output = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: output, PRIVATE_MEDIA: await runtime.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
    } as unknown as Env;
    const request = async (path: string, method: string, body?: unknown) => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);
    const liveHtml = async () => {
      const page = await DB.prepare(`SELECT pub.manifest_key AS manifestKey FROM business_pages p
        JOIN page_publications pub ON pub.id = p.published_publication_id WHERE p.id = 'cancel-page'`).first<{ manifestKey: string }>();
      const manifest = JSON.parse(await (await output.get(page!.manifestKey))!.text()) as { artifacts: Array<{ key: string }> };
      return (await output.get(manifest.artifacts[0]!.key))!.text();
    };
    const version = async () => (await DB.prepare("SELECT publication_version AS v FROM business_pages WHERE id = 'cancel-page'")
      .first<{ v: number }>())!.v;
    const save = async (id: string, kind: string, draft: unknown, extra: Record<string, unknown> = {}) => request(`${root}/schedules/${id}`, "PUT", {
      kind, expectedRevision: 0, expectedGeneration: 0, timezone: "UTC", allDay: false, draft, idempotencyKey: `save-${id}`, ...extra,
    });
    const publish = async (id: string, saved: { revision: number; generation: number }) => request(`${root}/schedules/${id}/publish`, "POST", {
      expectedRevision: saved.revision, expectedGeneration: saved.generation, operationId: `publish-${id}`, idempotencyKey: `publish-${id}`,
    });

    expect((await request("/admin/businesses", "POST", { businessId: "cancel-business", name: "Cancel business", imagePlanTier: "T2" })).status).toBe(201);
    expect((await request("/admin/businesses/cancel-business/pages", "POST", { pageId: "cancel-page", title: "Cancel page",
      slug: "cancel-page", language: "en", templateId: "profile-default", initialProfile: profile })).status).toBe(201);

    // Drafts the server refuses: no announcement text in either language, and an override or offer with no dates.
    const empty = await save("empty-notice", "announcement", { message: { en: "  ", ar: "" } });
    expect(empty.status).toBe(400);
    expect(await empty.text()).toContain("announcement_text_required");
    const dateless = await save("dateless-override", "availability_override", { state: "closed" });
    expect(dateless.status).toBe(400);
    expect(await dateless.text()).toContain("schedule_dates_required");
    const badOverride = await save("bad-override", "availability_override", { state: "maybe" },
      { startsAtUtc: "2027-01-01T09:00:00Z", endsAtUtc: "2027-01-01T10:00:00Z" });
    expect(badOverride.status).toBe(400);
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM page_schedules").first<{ n: number }>())!.n).toBe(0);

    expect((await request(`${root}/publish`, "POST", { expectedDraftRevision: 1, operationId: "baseline", idempotencyKey: "baseline" })).status).toBe(200);
    expect(await liveHtml()).toContain("10:30–20:30");

    // A weekly schedule replaces the page's own hours while it is live.
    const weeklySaved = await (await save("weekly", "weekly_hours", [
      { weekday: 1, startMinute: 420, endMinute: 1080, allDay: false },
      { weekday: 2, startMinute: 420, endMinute: 1080, allDay: false },
    ])).json() as { revision: number; generation: number };
    const weeklyPublished = await publish("weekly", weeklySaved);
    expect(weeklyPublished.status, await weeklyPublished.clone().text()).toBe(200);
    const weekly = (await weeklyPublished.json() as { schedule: { revision: number; generation: number; state: string } }).schedule;
    expect(weekly.state).toBe("active");
    const withSchedule = await liveHtml();
    expect(withSchedule).toContain("07:00–18:00");
    expect(withSchedule).not.toContain("10:30–20:30");

    // An announcement saved the way both editors write it ({ message: { en, ar } }) publishes instead of breaking the page.
    const noticeSaved = await (await save("notice", "announcement", { message: { en: "Closed for the holiday", ar: "" } })).json() as { revision: number; generation: number };
    const noticePublished = await publish("notice", noticeSaved);
    expect(noticePublished.status).toBe(200);
    const notice = await noticePublished.json() as { revision: number; generation: number; state: string };
    expect(notice.state).toBe("active");
    expect((await request(`${root}/publish`, "POST", { expectedDraftRevision: 1, operationId: "with-notice", idempotencyKey: "with-notice" })).status).toBe(200);
    expect(await liveHtml()).toContain("Closed for the holiday");

    // Cancelling the live weekly schedule republishes the page with its own hours again.
    const before = await version();
    const cancelledWeekly = await request(`${root}/schedules/weekly/cancel`, "POST", {
      expectedRevision: weekly.revision, expectedGeneration: weekly.generation, idempotencyKey: "cancel-weekly",
    });
    expect(cancelledWeekly.status, await cancelledWeekly.clone().text()).toBe(200);
    const cancelledBody = await cancelledWeekly.json() as { state: string; publication: { version: number } | null };
    expect(cancelledBody.state).toBe("cancelled");
    expect(cancelledBody.publication?.version).toBe(before + 1);
    const afterWeekly = await liveHtml();
    expect(afterWeekly).toContain("10:30–20:30");
    expect(afterWeekly).not.toContain("07:00–18:00");
    expect(afterWeekly).toContain("Closed for the holiday");

    // Cancelling the live announcement takes it off the page too.
    const cancelledNotice = await request(`${root}/schedules/notice/cancel`, "POST", {
      expectedRevision: notice.revision, expectedGeneration: notice.generation, idempotencyKey: "cancel-notice",
    });
    expect(cancelledNotice.status).toBe(200);
    expect(await liveHtml()).not.toContain("Closed for the holiday");

    // Cancelling a draft that was never live leaves the published page alone.
    const draftSaved = await (await save("draft-hours", "weekly_hours", [{ weekday: 3, startMinute: 600, endMinute: 700, allDay: false }]))
      .json() as { revision: number; generation: number };
    const unchanged = await version();
    const cancelledDraft = await request(`${root}/schedules/draft-hours/cancel`, "POST", {
      expectedRevision: draftSaved.revision, expectedGeneration: draftSaved.generation, idempotencyKey: "cancel-draft",
    });
    expect(cancelledDraft.status).toBe(200);
    expect(await cancelledDraft.json()).not.toHaveProperty("publication");
    expect(await version()).toBe(unchanged);

    // An announcement whose end has already passed is refused, not published as live (job 7).
    const endedSaved = await (await save("ended-notice", "announcement", { message: { en: "Yesterday only", ar: "" } },
      { startsAtUtc: "2026-01-01T09:00:00Z", endsAtUtc: "2026-01-02T09:00:00Z" })).json() as { revision: number; generation: number };
    const beforeEnded = await version();
    const ended = await publish("ended-notice", endedSaved);
    expect(ended.status).toBe(422);
    expect(await ended.text()).toContain("schedule_already_ended");
    expect(await version()).toBe(beforeEnded);
    expect(await liveHtml()).not.toContain("Yesterday only");

    // Two live announcements: the page shows the one that started later, whatever their ids (job 7: overlaps were
    // accepted and the page showed whichever id sorted last). "zz-always" has no dates; "aa-dated" started an hour ago.
    const always = await (await save("zz-always", "announcement", { message: { en: "Always notice", ar: "" } })).json() as { revision: number; generation: number };
    expect((await publish("zz-always", always)).status).toBe(200);
    const dated = await (await save("aa-dated", "announcement", { message: { en: "Dated notice", ar: "" } },
      { startsAtUtc: new Date(Date.now() - 3_600_000).toISOString(), endsAtUtc: new Date(Date.now() + 3_600_000).toISOString() }))
      .json() as { revision: number; generation: number };
    const datedPublished = await publish("aa-dated", dated);
    expect(datedPublished.status, await datedPublished.clone().text()).toBe(200);
    expect((await datedPublished.json() as { state: string }).state).toBe("active");
    expect((await request(`${root}/publish`, "POST", { expectedDraftRevision: 1, operationId: "two-notices", idempotencyKey: "two-notices" })).status).toBe(200);
    const both = await liveHtml();
    expect(both).toContain("Dated notice");
    expect(both).not.toContain("Always notice");
  });
});
