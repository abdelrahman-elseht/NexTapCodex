import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";
import { republishLivePage } from "../../workers/phase1-foundation/src/domain/schedule-republish";

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);
const profile = {
  language: "en", direction: "ltr", brandName: "Skip", businessName: "Skip",
  logo: { src: "logo.svg", alt: "Skip" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Skip" }, gallery: [] as unknown[], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Skip" },
};

/** Counts every call on an R2 bucket, and every D1 statement or batch. */
function counted<T extends object>(target: T, counts: Record<string, number>, prefix: string): T {
  return new Proxy(target, { get(object, key, receiver) {
    const value = Reflect.get(object, key, receiver);
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      const name = String(key);
      if (prefix !== "d1" || name === "batch") counts[`${prefix}.${name}`] = (counts[`${prefix}.${name}`] ?? 0) + 1;
      const result = (value as (...inner: unknown[]) => unknown).apply(object, args);
      if (prefix === "d1" && name === "prepare") return statement(result as object, counts);
      return result;
    };
  } });
}
function statement(target: object, counts: Record<string, number>): object {
  return new Proxy(target, { get(object, key, receiver) {
    const value = Reflect.get(object, key, receiver);
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      const result = (value as (...inner: unknown[]) => unknown).apply(object, args);
      if (String(key) === "bind") return statement(result as object, counts);
      if (["first", "all", "run", "raw"].includes(String(key))) counts["d1.query"] = (counts["d1.query"] ?? 0) + 1;
      return result;
    };
  } });
}

describe("publish skips photos that are already published", () => {
  let runtime: Miniflare | undefined;
  afterEach(async () => { await runtime?.dispose(); });

  it("reads and writes only new or missing photos, and still repairs a missing copy", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "photo-skip" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const rawDb = await runtime.getD1Database("DB");
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const sql of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await rawDb.prepare(sql).run();
      }
    }
    await rawDb.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    await rawDb.prepare("INSERT INTO staff_slug_capabilities (subject, granted_by, granted_at) VALUES ('test-admin', 'test-admin', '2026-11-30T00:00:00Z')")
      .run();
    const ASSETS = { fetch: async (input: string) => {
      try { return new Response(await readFile(new URL(`.${new URL(input).pathname}`, `${publicFolder.href}/`))); }
      catch { return new Response("missing", { status: 404 }); }
    } };
    const counts: Record<string, number> = {};
    const rawPublic = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    const rawPrivate = await runtime.getR2Bucket("PRIVATE_MEDIA");
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      DB: counted(rawDb, counts, "d1"), PUBLIC_OUTPUT: counted(rawPublic, counts, "public"),
      PRIVATE_MEDIA: counted(rawPrivate, counts, "private"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS,
    } as unknown as Env;
    const request = (path: string, method = "GET", body?: unknown) => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);
    const base = "/admin/businesses/skip-business/pages/skip-page";
    expect((await request("/admin/businesses", "POST", { businessId: "skip-business", name: "Skip business", imagePlanTier: "T2" })).status).toBe(201);
    expect((await request("/admin/businesses/skip-business/pages", "POST", {
      pageId: "skip-page", title: "Skip page", slug: "skip-page", language: "en", templateId: "profile-default", initialProfile: profile,
    })).status).toBe(201);

    // Distinct photos: the same AVIF with a different last byte of its image data each time (the boxes stay valid).
    const avif = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
    let serial = 0;
    const upload = async () => {
      const bytes = avif.slice();
      bytes[bytes.byteLength - 1] = (bytes[bytes.byteLength - 1]! + ++serial) & 0xff;
      const response = await app.request(`${base}/media`, {
        method: "PUT", headers: { ...headers, "content-type": "image/avif" }, body: bytes,
      }, env);
      expect(response.status).toBe(201);
      return (await response.json() as { id: string }).id;
    };
    let revision = 1;
    const setPhotos = async (ids: string[]) => {
      const [cover, ...gallery] = ids;
      const response = await request(`${base}/sections/profile-view`, "PUT", { expectedRevision: revision, content: {
        ...profile, cover: { ...profile.cover, mediaAssetId: cover }, gallery: gallery.map((id, index) => ({ src: "", alt: `Photo ${index}`, mediaAssetId: id })),
      } });
      expect(response.status).toBe(200);
      revision += 1;
    };
    const publish = async (id: string) => {
      for (const key of Object.keys(counts)) delete counts[key];
      const response = await request(`${base}/publish`, "POST", { expectedDraftRevision: revision, operationId: id, idempotencyKey: id });
      expect(response.status).toBe(200);
      const result = await response.json() as { htmlKey: string };
      const html = await (await rawPublic.get(result.htmlKey))!.text();
      const media = [...new Set([...html.matchAll(/\/media\/([A-Za-z0-9_%.-]+\.avif)/g)].map((match) => `media/${match[1]}`))];
      // Every photo the page links to is in R2 with its bytes, so a skip never leaves a page pointing at nothing.
      for (const key of media) expect(await rawPublic.head(key), key).not.toBeNull();
      return { counts: { ...counts }, media };
    };

    let photos = [await upload(), await upload(), await upload()];
    await setPhotos(photos);
    const runs: Record<string, Record<string, number>> = {};
    const first = await publish("first");
    runs.first = first.counts;
    expect(first.media).toHaveLength(3);
    runs.same = (await publish("same")).counts;

    photos = [await upload(), photos[1]!, photos[2]!];
    await setPhotos(photos);
    runs.oneChanged = (await publish("one")).counts;

    photos = [await upload(), await upload(), await upload()];
    await setPhotos(photos);
    runs.allChanged = (await publish("all")).counts;

    // A page published before the static host existed has the photo but not its media/<publicId> copy: publish writes it.
    const missing = (await rawPublic.list({ prefix: "media/media_" })).objects.map((object) => object.key)
      .find((key) => key.includes(encodeURIComponent(photos[1]!)));
    expect(missing).toBeTruthy();
    await rawPublic.delete(missing!);
    const repaired = await publish("repair");
    runs.repairOne = repaired.counts;
    expect(await rawPublic.head(missing!)).not.toBeNull();

    // The skip trusts only a file R2 really holds: a deleted public derivative or a wrong copy is written again.
    const sha = photos[2]!.split("_").at(-1)!;
    const derivative = (await rawPublic.list({ prefix: "media/skip-business/skip-page/" })).objects.map((object) => object.key)
      .find((key) => key.includes(sha));
    expect(derivative).toBeTruthy();
    await rawPublic.delete(derivative!);
    const wrongCopy = (await rawPublic.list({ prefix: "media/media_" })).objects.map((object) => object.key)
      .find((key) => key.includes(encodeURIComponent(photos[0]!)));
    await rawPublic.put(wrongCopy!, new Uint8Array([1, 2, 3]));
    runs.repairTwo = (await publish("repair-two")).counts;
    expect(await rawPublic.head(derivative!)).not.toBeNull();
    const fixed = await rawPublic.get(wrongCopy!);
    expect(fixed!.size).toBe(avif.byteLength);
    expect(fixed!.customMetadata?.sha256).toBe(photos[0]!.split("_").at(-1));

    // A republish of the live content (sold out, schedules, tier, the bot) skips the R2 checks of the live publication's
    // photos (owner, Dec 19): 2 head() reads per photo fewer than the owner's own Publish of the same page.
    const live = async (id: string) => {
      for (const key of Object.keys(counts)) delete counts[key];
      expect(await republishLivePage(env, { businessId: "skip-business", pageId: "skip-page", actorId: "test-admin", idempotencyKey: id }, "live")).not.toBeNull();
      return { ...counts };
    };
    runs.ownerSame = (await publish("owner-same")).counts;
    runs.liveSame = await live("live-same");
    expect(runs.ownerSame!["public.head"]! - (runs.liveSame!["public.head"] ?? 0)).toBe(2 * photos.length);
    expect(runs.liveSame!["private.get"] ?? 0).toBe(0);
    // The cost of that: a live photo's copy deleted from R2 by mistake is not noticed by a live republish, and the owner's
    // next Publish writes it again.
    const lost = (await rawPublic.list({ prefix: "media/media_" })).objects.map((object) => object.key)
      .find((key) => key.includes(encodeURIComponent(photos[1]!)));
    await rawPublic.delete(lost!);
    await live("live-after-loss");
    expect(await rawPublic.head(lost!)).toBeNull();
    runs.ownerRepair = (await publish("owner-repair")).counts;
    expect(await rawPublic.head(lost!)).not.toBeNull();
    expect(runs.ownerRepair!["private.get"] ?? 0).toBe(1);

    if (process.env.NEXTAP_PRINT_COUNTS) process.stderr.write(`${JSON.stringify(runs)}\n`);
    // Unchanged photos are not read from the private bucket again.
    expect(runs.same!["private.get"] ?? 0).toBe(0);
    expect(runs.oneChanged!["private.get"] ?? 0).toBe(1);
    expect(runs.allChanged!["private.get"] ?? 0).toBe(3);
    expect(runs.repairOne!["private.get"] ?? 0).toBe(1);
    expect(runs.repairTwo!["private.get"] ?? 0).toBe(2);
  });
});
