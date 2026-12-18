import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { storeSharedStaticFiles } from "../../workers/phase1-foundation/src/domain/public-static-host";
import { NOT_FOUND_HTML, NOT_FOUND_PAGE_KEY } from "../../workers/phase1-foundation/src/profile-ui/site/not-found-page";

/** An empty guest-page store: nothing is published, so every page address misses. */
const emptyBucket = { get: async () => null, head: async () => null };
/** A database with no rows: no page, no staff identity. */
const statement = { bind: () => statement, first: async () => null, all: async () => ({ results: [] }), run: async () => ({ success: true }) };
const emptyDb = { prepare: () => statement, batch: async () => [] };
const env = (appEnv = "local") => ({ APP_ENV: appEnv, LOCAL_TEST_AUTH: "true", DB: emptyDb, PUBLIC_OUTPUT: emptyBucket } as unknown as Env);

describe("guest page addresses with no page", () => {
  it("sends a language address the page does not publish to the page itself", async () => {
    for (const language of ["ar", "en"]) {
      const response = await app.request(`/b/no-arabic/${language}`, {}, env());
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe("/b/no-arabic");
    }
    // The hosted staging Worker has no local routes; the same rule applies to its misses.
    expect((await app.request("/b/no-arabic/ar", {}, env("staging"))).headers.get("location")).toBe("/b/no-arabic");
  });

  it("answers any other unknown guest address with the bilingual HTML page and status 404", async () => {
    for (const path of ["/b/nope", "/b/nope/free", "/b/nope/waiter", "/b/nope/extra"]) {
      const response = await app.request(path, {}, env());
      expect(response.status, path).toBe(404);
      expect(response.headers.get("content-type")).toMatch(/^text\/html/);
      const html = await response.text();
      expect(html).toContain("This page isn't available");
      expect(html).toContain("هذه الصفحة غير متاحة");
      expect(html).toContain('href="/"');
      expect(html.match(/<a href="\/" lang="en">(.*?)<\/a>/s)?.[1]).toBe("Back to NexTap");
      expect(html.match(/<a href="\/" lang="ar" dir="rtl">(.*?)<\/a>/s)?.[1]).toBe("العودة إلى NexTap");
      expect(html.match(/Back to NexTap/g)).toHaveLength(1);
      expect(html.match(/العودة إلى NexTap/g)).toHaveLength(1);
    }
  });

  it("keeps the JSON 404 for API and other non-guest paths", async () => {
    for (const path of ["/api/unknown", "/nope", "/local/unknown"]) {
      const response = await app.request(path, { headers: { "x-local-test-staff": "test-admin" } }, env());
      expect(response.status, path).toBe(404);
      expect(response.headers.get("content-type")).toMatch(/^application\/json/);
      expect(await response.json()).toMatchObject({ error: "not_found" });
    }
  });

  it("is small, self-contained and written to the static host", async () => {
    expect(gzipSync(NOT_FOUND_HTML).byteLength).toBeLessThan(2048);
    expect(NOT_FOUND_HTML).not.toMatch(/<script|<link|@import|url\(|src=/i);
    const written: Record<string, { body: string; type: string | undefined }> = {};
    const bucket = { head: async () => null, put: async (key: string, body: Uint8Array, options: { httpMetadata?: { contentType?: string } }) => {
      written[key] = { body: new TextDecoder().decode(body), type: options.httpMetadata?.contentType };
    } };
    const changed = await storeSharedStaticFiles({ PUBLIC_OUTPUT: bucket } as never, async () => null);
    expect(changed).toContain(`/${NOT_FOUND_PAGE_KEY}`);
    expect(written[NOT_FOUND_PAGE_KEY]).toEqual({ body: NOT_FOUND_HTML, type: "text/html; charset=utf-8" });
  });
});
