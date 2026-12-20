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
      OPENROUTER_API: { fetch: async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { model: string; questions?: Record<string, { instructions: string; criteria: Record<string, string> }>; state?: unknown };
        calls.push(body);
        const usage = { input_tokens: 100, output_tokens: 0, cost: 0.0001 };
        if (url.endsWith("/decisions")) {
          // Each question's winning option, by its criteria label.
          const pick = (key: string, label: (text: string) => boolean) => {
            const criteria = body.questions![key]!.criteria;
            const option = Object.keys(criteria).find((option) => label(criteria[option]!)) ?? "o0";
            return { type: "choice", choice: option, probabilities: { [option]: 0.95 }, confidence: 0.95 };
          };
          const answers: Record<string, unknown> = {};
          for (const [key, question] of Object.entries(body.questions!)) {
            const prompt = question.instructions;
            answers[key] = prompt.includes("instructions addressed to an AI") ? pick(key, (text) => text.startsWith("no,"))
              : prompt.includes("normal operations request") ? pick(key, (text) => text.startsWith("normal"))
              : prompt.includes("What does the café owner want") ? pick(key, (text) => text.includes("sold out"))
              : prompt.includes("Which menu item is the message about") ? pick(key, (text) => text.includes("موكا"))
              : prompt.includes("What does the photo show") ? pick(key, (text) => text.includes("menu page"))
              : prompt.includes("can its text be read") || prompt.includes("show prices") || prompt.includes("right price") ? pick(key, (text) => text === "yes")
              : pick(key, () => true);
          }
          return new Response(JSON.stringify({ answers, usage }));
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ rows: [{ nameAr: "لاتيه", price: 75 }] }) } }],
          usage: { prompt_tokens: 100, completion_tokens: 10, cost: 0.0001 } }));
      } } as unknown as NonNullable<Env["OPENROUTER_API"]> };
  });

  afterEach(async () => miniflare?.dispose());

  const as = (subject: string) => ({ "x-local-test-staff": subject });

  it("is for administrators only, and off in production or without the switch", async () => {
    const page = await app.request("/admin/ai-check", { headers: as("test-admin") }, env);
    expect(page.status).toBe(200);
    // Every inline script must at least parse: one broken string once left the page doing nothing at all.
    const scripts = [...(await page.text()).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    for (const script of scripts) expect(() => new Function(script)).not.toThrow();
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
    expect(JSON.stringify(calls[0]?.state)).toContain('"format":"ogg"');
    expect(result.menu.rows).toEqual([expect.objectContaining({ "name AR": "لاتيه", price: "75", unsure: [] })]);
    expect(calls.map((call) => call.model)).toEqual(["liquid/d1.3-ultra", "liquid/d1.3-ultra", "z-ai/glm-5.3-flash", "liquid/d1.3-ultra"]);
    expect(calls.filter((call) => call.model === "z-ai/glm-5.3-flash").every((call) => (call.usage as { include?: boolean })?.include === true)).toBe(true);
    expect(result.usage).toHaveLength(4);
    expect(result.totalCostUsd).toBe(0.0004);
  });

  it("still lets GLM read a photo d1 is unsure of, marked, and shows d1's own answers", async () => {
    const decide = env.OPENROUTER_API!.fetch.bind(env.OPENROUTER_API);
    // d1 spreads its answer to "What does the photo show" evenly, so the gate is not passed.
    env = { ...env, OPENROUTER_API: { fetch: async (url: string, init: RequestInit) => {
      const response = await (decide as unknown as (u: string, i: RequestInit) => Promise<Response>)(url, init);
      if (!url.endsWith("/decisions")) return response;
      const body = await response.json() as { answers: Record<string, unknown>; usage: unknown };
      const sent = JSON.parse(String(init.body)) as { questions: Record<string, { instructions: string }> };
      for (const [key, question] of Object.entries(sent.questions)) {
        if (question.instructions.includes("What does the photo show")) body.answers[key] = { type: "choice", choice: "o3", probabilities: { o3: 0.4, o5: 0.35, o0: 0.25 } };
      }
      return new Response(JSON.stringify(body));
    } } as unknown as NonNullable<Env["OPENROUTER_API"]> };
    const form = new FormData();
    form.set("menu", new File([new Uint8Array([1, 2, 3])], "menu.jpg", { type: "image/jpeg" }));
    const result = await (await app.request("/admin/ai-check", { method: "POST", headers: as("test-admin"), body: form }, env)).json() as {
      menu: { images: Array<Record<string, unknown>>; rows: unknown[]; d1: { answers: Record<string, { choice: string }> } } };
    expect(result.menu.images).toEqual([expect.objectContaining({ status: "read_unsure", skipped: "unsure", rows: 1 })]);
    expect(result.menu.rows).toHaveLength(1);
    expect(result.menu.d1.answers.kind).toMatchObject({ choice: "menu_page" });
    expect(result.menu.d1.answers.guard).toMatchObject({ choice: "clean" });
  });
});
