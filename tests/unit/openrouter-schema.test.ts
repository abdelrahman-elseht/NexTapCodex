// Covers the writer's JSON schemas (bot/openrouter-schema.ts): for each purpose the schema accepts the answer shapes the parsers read from the prompt's own format and
// rejects wrong ones, only a small keyword subset is used (providers differ on the rest), the switch (default off, eval override) and the call's wire format with its
// fallback to json_object when a provider refuses the schema. No real call is made.
import { describe, expect, it } from "vitest";
import { brandCopySchema, JSON_SCHEMA_PURPOSES, otherLanguageSchema, SCHEMAS, schemaEnabled } from "../../workers/phase1-foundation/src/bot/openrouter-schema";
import { openRouterTextModel, type OpenRouterEnv, type UsageEntry } from "../../workers/phase1-foundation/src/bot/openrouter";
import { parseAddOns, parseArabicName, parseDescriptions, parseMenuRows, parseOtherLanguage, parsePhotoChoice, parseProfileFields, fromNumbers } from "../../workers/phase1-foundation/src/bot/openrouter-parse";

type Schema = Record<string, unknown>;
const KEYWORDS = new Set(["type", "properties", "required", "additionalProperties", "items", "anyOf", "enum"]);
/** A validator for the keyword subset the schemas use (also asserts nothing else is used). */
function valid(schema: Schema, value: unknown): boolean {
  for (const key of Object.keys(schema)) expect(KEYWORDS.has(key), `keyword ${key}`).toBe(true);
  if (schema.anyOf) return (schema.anyOf as Schema[]).some((option) => valid(option, value));
  if (schema.enum && !(schema.enum as unknown[]).includes(value)) return false;
  switch (schema.type) {
    case "string": return typeof value === "string";
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "integer": return Number.isInteger(value);
    case "boolean": return typeof value === "boolean";
    case "array": return Array.isArray(value) && value.every((entry) => valid(schema.items as Schema, entry));
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const record = value as Record<string, unknown>, properties = (schema.properties ?? {}) as Record<string, Schema>;
      if (((schema.required ?? []) as string[]).some((key) => !(key in record))) return false;
      return Object.entries(record).every(([key, entry]) => key in properties ? valid(properties[key]!, entry)
        : schema.additionalProperties === false ? false : typeof schema.additionalProperties === "object" ? valid(schema.additionalProperties as Schema, entry) : true);
    }
    default: return !schema.type;
  }
}

const items = [{ key: "i1", name: "Latte", section: "Hot" }];
const FIXTURES: Record<string, { ok: unknown[]; bad: unknown[] }> = {
  "bot.new_item": { ok: [{}, { nameAr: "لاتيه", nameEn: "Latte", price: 75 }], bad: [{ price: "75" }, { extra: 1 }, []] },
  "bot.split": { ok: [{ parts: ["a", "b"] }, { parts: [] }], bad: [{}, { parts: "a" }, { parts: [1] }] },
  "bot.translate": { ok: [{ name: "لاتيه" }], bad: [{}, { name: 5 }] },
  "bot.announcement": { ok: [{ text: "ماتش النهارده" }], bad: [{}, { text: 5 }] },
  "profile.read": { ok: [{}, { nameAr: "جريفين", nameEn: "Griffin", area: "Maadi", phone: "0100", whatsapp: "0122", address: "x", hours: "9-5" }], bad: [{ phone: 100 }, { nameEn: ["a"] }] },
  "profile.arabic_name": { ok: [{ name: "جريفين" }], bad: [{}, { name: null }] },
  "menu.read": { ok: [
    { sections: [{ section: { en: "Sourdough" }, rows: [["Pastrami Sourdough", 180], ["كابتشينو", "Cappuccino", 45, { sizes: [{ label: "S", price: 45 }, { label: "D", price: 60 }], tags: ["NEW"], options: [{ title: "إضافات", multi: true, choices: [{ label: "جبنة", plus: 10 }] }], facts: [{ label: "kcal", value: "200" }], includes: ["a"], descriptionEn: "x" }]] }, { rows: [["Water", 20]] }] },
    { sections: [] }], bad: [{ rows: [] }, { sections: [{ rows: "x" }] }, { sections: [{ rows: [[true]] }] }, { sections: [{ rows: [[{ sizes: [{ label: "S" }] }]] }] }, { sections: [{ section: "Hot", rows: [] }] }] },
  "menu.addons": { ok: [{ categories: [{ key: "k1", groups: [{ titleAr: "إضافات", titleEn: "Extras", names: [{ ar: "جبنة", en: "Cheese" }, { en: "Fries" }] }] }] }, { categories: [] }], bad: [{ categories: [{ key: "k1" }] }, { categories: [{ key: "k1", groups: [{ names: ["Cheese"] }] }] }, { categories: [{ key: "k1", groups: [{ names: [{ ar: "x", price: 5 }] }] }] }] },
  "copy.descriptions": { ok: [{ items: [{ key: "i1", ar: "قهوة", en: "Coffee" }, { key: "i2" }] }], bad: [{ items: [{ ar: "x" }] }, { items: [{ key: "i1", en: 5 }] }, {}] },
  "photo.group": { ok: [{ groups: ["i1", { label: "muffin", labelAr: "مافن", children: ["i2", { label: "a", labelAr: "ب", children: ["i3"] }] }] }], bad: [{ groups: [{ label: "x", children: ["i1"] }] }, { groups: [5] }, { groups: "i1" }] },
  "photo.describe": { ok: [{ description: "A cup of coffee" }], bad: [{}, { description: 5 }] },
  "photo.second_opinion": { ok: [{ choice: 0, confidence: 0.2 }, { choice: 3, confidence: 1 }], bad: [{ choice: 1.5, confidence: 1 }, { choice: 1 }, { choice: "1", confidence: 1 }] },
};

describe("writer JSON schemas", () => {
  it("has a schema and fixtures for every static purpose, using only the supported keywords", () => {
    expect(Object.keys(FIXTURES).sort()).toEqual(Object.keys(SCHEMAS).sort());
  });

  it.each(Object.keys(FIXTURES))("%s: accepts the prompt's answer shapes and rejects wrong ones", (purpose) => {
    for (const ok of FIXTURES[purpose]!.ok) expect(valid(SCHEMAS[purpose]!, ok), JSON.stringify(ok)).toBe(true);
    for (const bad of FIXTURES[purpose]!.bad) expect(valid(SCHEMAS[purpose]!, bad), JSON.stringify(bad)).toBe(false);
  });

  it("the schema-valid fixtures are answers the parsers read (the schema never allows what a parser would throw away whole)", () => {
    const [menu] = FIXTURES["menu.read"]!.ok;
    expect(parseMenuRows(menu).map((row) => row.nameEn ?? row.nameAr)).toEqual(["Pastrami Sourdough", "Cappuccino", "Water"]);
    expect(parseAddOns(FIXTURES["menu.addons"]!.ok[0], [{ key: "k1", title: "Hot", items: [] }])).toEqual([{ key: "k1", groups: [{ titleAr: "إضافات", titleEn: "Extras", names: [{ ar: "جبنة", en: "Cheese" }, { en: "Fries" }] }] }]);
    expect(parseDescriptions(FIXTURES["copy.descriptions"]!.ok[0], [{ key: "i1", name: "Latte", section: "Hot" }, { key: "i2", name: "Tea", section: "Hot" }])).toEqual([{ key: "i1", ar: "قهوة", en: "Coffee" }]);
    expect(parseArabicName(FIXTURES["profile.arabic_name"]!.ok[0])).toBe("جريفين");
    expect(parseProfileFields(FIXTURES["profile.read"]!.ok[1])).toMatchObject({ nameAr: "جريفين", nameEn: "Griffin", area: "Maadi" });
    expect(parsePhotoChoice(FIXTURES["photo.second_opinion"]!.ok[0], 3)).toEqual({ index: null, confidence: 0.2 });
    expect(fromNumbers(FIXTURES["photo.group"]!.ok[0], ["a", "b", "c"])).toEqual(["a", { label: "muffin", labelAr: "مافن", children: ["b", { label: "a", labelAr: "ب", children: ["c"] }] }]);
    expect(items).toHaveLength(1);
  });

  it("the brand copy schema is built from the call: its tones, languages, services and sections", () => {
    const schema = brandCopySchema({ tones: ["friendly", "premium"], languages: ["ar", "en"], about: true, services: [{ id: "events" }] });
    const answer = { options: [{ tone: "friendly", about: { ar: { heading: "عن", body: "مكان" }, en: { body: "A place" } }, services: [{ id: "events", ar: { title: "أمسيات", description: "موسيقى", actionLabel: "احجز" }, en: { title: "Nights", description: "Music" } }] }] };
    expect(valid(schema, answer)).toBe(true);
    expect(valid(schema, { options: [{ tone: "playful", about: { en: { body: "x" } } }] })).toBe(false); // a tone nobody asked for
    expect(valid(schema, { options: [{ tone: "friendly", about: answer.options[0]!.about, services: [{ id: "pool", ar: { title: "a", description: "b" }, en: { title: "a", description: "b" } }] }] })).toBe(false); // a service not sent
    expect(valid(schema, { options: [{ tone: "friendly" }] })).toBe(false); // what an option has is required: a decoder may not stop at the tone
    expect(valid(schema, { options: [{ tone: "friendly", about: { en: { body: "A place" } }, services: answer.options[0]!.services }] })).toBe(false); // every asked language
    expect(valid(schema, { options: [{ tone: "friendly", about: { ...answer.options[0]!.about, fr: { body: "x" } }, services: answer.options[0]!.services }] })).toBe(false); // a language not asked for
    expect(valid(schema, { options: [{ tone: "friendly", about: { ar: { heading: "h" }, en: { body: "x" } }, services: answer.options[0]!.services }] })).toBe(false); // a body is required
    expect(valid(schema, { options: [{ tone: "friendly", about: answer.options[0]!.about, services: [{ id: "events", ar: { description: "b" }, en: { title: "a", description: "b" } }] }] })).toBe(false); // a title is required
    const aboutOnly = brandCopySchema({ tones: ["friendly"], languages: ["en"], about: true, services: [] });
    expect(valid(aboutOnly, { options: [{ tone: "friendly", about: { en: { body: "x" } } }] })).toBe(true);
    expect(valid(aboutOnly, { options: [{ tone: "friendly", about: { en: { body: "x" } }, services: [] }] })).toBe(false); // services were not asked for
  });

  it("the other-language schema has one key per entry: a string for a name only, an object when there is a description, all required", () => {
    const entries = [{ key: "i1", kind: "item" as const, name: { lang: "en" as const, text: "Latte" } }, { key: "i2", kind: "item" as const, name: { lang: "en" as const, text: "Cappuccino" }, description: { lang: "en" as const, text: "Coffee" } },
      { key: "i3", kind: "item" as const, description: { lang: "en" as const, text: "Only text" } }];
    const schema = otherLanguageSchema(entries);
    const answer = { written: { i1: "لاتيه", i2: { name: "كابتشينو", description: "قهوة" }, i3: { description: "نص" } } };
    expect(valid(schema, answer)).toBe(true);
    expect(parseOtherLanguage(answer, entries)).toEqual([{ key: "i1", name: "لاتيه" }, { key: "i2", name: "كابتشينو", description: "قهوة" }, { key: "i3", description: "نص" }]);
    expect(valid(schema, { written: {} })).toBe(false); // may not stop early
    expect(valid(schema, { written: { ...answer.written, i2: "كابتشينو" } })).toBe(false); // an entry with a description is answered as an object
    expect(valid(schema, { written: { ...answer.written, i1: { name: "x" } } })).toBe(false);
    expect(valid(schema, { written: { ...answer.written, i9: "x" } })).toBe(false); // a key that was not sent
    expect(valid(schema, { items: [] })).toBe(false);
  });

  it("is on only for the purposes measured, and switched per purpose by the eval-only override", () => {
    // Only what the live evals showed no loss on (2026-12-21): the brand writer. Every other purpose stays json_object.
    expect([...JSON_SCHEMA_PURPOSES]).toEqual(["copy.write"]);
    expect(schemaEnabled("menu.read", "off")).toBe(false);
    expect(schemaEnabled("menu.read", "all")).toBe(true);
    expect(schemaEnabled("menu.read", "menu.read, copy.write")).toBe(true);
    expect(schemaEnabled("menu.translate", "menu.read, copy.write")).toBe(false);
    expect(schemaEnabled(undefined, "all")).toBe(false);
    expect(schemaEnabled("menu.read", undefined)).toBe(JSON_SCHEMA_PURPOSES.has("menu.read"));
  });
});

function sequenceApi(replies: Array<{ status: number; content?: unknown }>) {
  const calls: Array<{ body: Record<string, unknown> }> = [];
  const api = { fetch: async (_url: string, init: RequestInit) => {
    calls.push({ body: JSON.parse(String(init.body)) });
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)]!;
    if (reply.status !== 200) return new Response(JSON.stringify({ error: { message: "nope" } }), { status: reply.status });
    return new Response(JSON.stringify({ provider: "Wafer", usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.00001 }, choices: [{ message: { content: JSON.stringify(reply.content) } }] }));
  } };
  const env: OpenRouterEnv = { OPENROUTER_API_KEY: "k", AI_MODELS_ENABLED: "true", OPENROUTER_API: api as unknown as NonNullable<OpenRouterEnv["OPENROUTER_API"]> };
  return { calls, env };
}

describe("json_schema on the wire", () => {
  const describePhoto = (env: OpenRouterEnv, usage: UsageEntry[] = []) => openRouterTextModel(env, { record: (entry) => usage.push(entry) }).describePhoto!({ bytes: new Uint8Array([1]).buffer, mimeType: "image/jpeg" }, { batch: false });

  it("asks for json_object by default and for the purpose's strict json_schema when it is switched on, never with require_parameters", async () => {
    const off = sequenceApi([{ status: 200, content: { description: "coffee" } }]);
    expect(await describePhoto(off.env)).toBe("coffee");
    expect(off.calls[0]!.body.response_format).toEqual({ type: "json_object" });
    const on = sequenceApi([{ status: 200, content: { description: "coffee" } }]);
    expect(await describePhoto({ ...on.env, MODEL_SCHEMA: "photo.describe" })).toBe("coffee");
    expect(on.calls[0]!.body.response_format).toEqual({ type: "json_schema", json_schema: { name: "photo_describe", strict: true, schema: SCHEMAS["photo.describe"] } });
    expect(JSON.stringify(on.calls[0]!.body.provider)).not.toContain("require_parameters");
  });

  it("retries once with json_object when a provider refuses the schema (400), and says so on the meter", async () => {
    const { calls, env } = sequenceApi([{ status: 400 }, { status: 200, content: { description: "coffee" } }]);
    const usage: UsageEntry[] = [];
    expect(await describePhoto({ ...env, MODEL_SCHEMA: "all" }, usage)).toBe("coffee");
    expect(calls.map((call) => (call.body.response_format as { type: string }).type)).toEqual(["json_schema", "json_object"]);
    expect(usage.map((entry) => ({ error: entry.error, retries: entry.retries, schemaFallback: entry.schemaFallback }))).toEqual([
      { error: expect.stringContaining("http 400"), retries: undefined, schemaFallback: undefined }, { error: undefined, retries: 1, schemaFallback: true }]);
  });

  it("does not use the fallback on a plain json_object call: a 400 there is a refusal and ends the call", async () => {
    const { calls, env } = sequenceApi([{ status: 400 }, { status: 200, content: { description: "coffee" } }]);
    await expect(describePhoto(env)).rejects.toThrow("text_model_unavailable");
    expect(calls).toHaveLength(1);
  });

  it("gives up after the fallback also fails, and a transient failure of the fallback is not retried again", async () => {
    const { calls, env } = sequenceApi([{ status: 400 }, { status: 503 }, { status: 200, content: { description: "coffee" } }]);
    await expect(describePhoto({ ...env, MODEL_SCHEMA: "all" })).rejects.toThrow("text_model_unavailable");
    expect(calls).toHaveLength(2);
  });
});
