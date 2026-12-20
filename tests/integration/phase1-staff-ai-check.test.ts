import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
// Covers the staff AI check page with a stand-in OpenRouter: administrators only, off in production and without the
// switch, and one press runs d1 on the voice note and the menu reader on the photo, reporting each call's cost.

const migrations = resolve("infra/cloudflare/d1/migrations");

describe("staff AI check", () => {
  let miniflare: Miniflare;
  let env: Env;
  let calls: Array<Record<string, unknown>>;

  beforeEach(async () => {
    calls = [];
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-staff-ai-check" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now'),('test-editor','editor',1,'now','now')`).run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      OPENROUTER_API_KEY: "test-key", AI_MODELS_ENABLED: "true",
      OPENROUTER_API: { fetch: async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { model: string; messages: Array<{ content: unknown }> };
        calls.push(body);
        const asked = JSON.stringify(body.messages);
        const content = body.model === "liquid/d1.3-ultra"
          ? (asked.includes("input_audio") ? { answers: [{ id: "guard", ranked: [{ option: "normal", confidence: 0.97 }] },
              { id: "intent", ranked: [{ option: "sold_out", confidence: 0.9 }] }, { id: "item", ranked: [{ option: "item:2", confidence: 0.88 }] }] }
            : asked.includes("r0:price") ? { answers: [{ id: "r0:price", ranked: [{ option: "yes", confidence: 0.95 }] }] }
            : { answers: [{ id: "guard", ranked: [{ option: "clean", confidence: 0.98 }] }, { id: "kind", ranked: [{ option: "menu_page", confidence: 0.95 }] },
              { id: "readable", ranked: [{ option: "yes", confidence: 0.93 }] }, { id: "prices", ranked: [{ option: "yes", confidence: 0.95 }] }] })
          : { rows: [{ nameAr: "لاتيه", price: 75 }] };
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 100, completion_tokens: 10, cost: 0.0001 } }));
      } } as unknown as NonNullable<Env["OPENROUTER_API"]> };
  });

  afterEach(async () => miniflare?.dispose());

  const as = (subject: string) => ({ "x-local-test-staff": subject });

  it("is for administrators only, and off in production or without the switch", async () => {
    expect((await app.request("/admin/ai-check", { headers: as("test-admin") }, env)).status).toBe(200);
    expect((await app.request("/admin/ai-check", { headers: as("test-editor") }, env)).status).toBe(403);
    expect((await app.request("/admin/ai-check", { headers: as("test-admin") }, { ...env, AI_MODELS_ENABLED: "false" })).status).toBe(503);
    // In production the local test sign-in is refused first; the route itself refuses production too.
    expect((await app.request("/admin/ai-check", { headers: as("test-admin") }, { ...env, APP_ENV: "production" })).status).not.toBe(200);
  });

  it("runs d1 on the voice note and the menu reader on the photo, and adds up OpenRouter's cost", async () => {
    const form = new FormData();
    form.set("voice", new File([new Uint8Array([79, 103, 103, 83])], "voice.ogg", { type: "audio/ogg" }));
    form.set("items", "لاتيه\nكابتشينو\nموكا مثلجة");
    form.set("menu", new File([new Uint8Array([1, 2, 3])], "menu.jpg", { type: "image/jpeg" }));
    const response = await app.request("/admin/ai-check", { method: "POST", headers: as("test-admin"), body: form }, env);
    expect(response.status).toBe(200);
    const result = await response.json() as { voice: { gated: Record<string, unknown> }; menu: { rows: Array<Record<string, unknown>> }; usage: unknown[]; totalCostUsd: number };
    expect(result.voice.gated).toMatchObject({ guard: { decided: true, optionId: "normal" }, intent: { decided: true, optionId: "sold_out" }, item: { decided: true, optionId: "item:2" } });
    expect(result.menu.rows).toEqual([expect.objectContaining({ "name AR": "لاتيه", price: "75", unsure: [] })]);
    expect(calls.map((call) => call.model)).toEqual(["liquid/d1.3-ultra", "liquid/d1.3-ultra", "z-ai/glm-5.3-flash", "liquid/d1.3-ultra"]);
    expect(calls.every((call) => (call.usage as { include?: boolean })?.include === true)).toBe(true);
    expect(result.usage).toHaveLength(4);
    expect(result.totalCostUsd).toBe(0.0004);
  });
});
