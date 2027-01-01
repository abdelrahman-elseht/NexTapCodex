// Owns the JSON schemas for the writer's (GLM's) answers, one per call purpose, and the switch that turns them on. A schema asks the provider to keep
// the answer inside the shape the prompt describes; it never replaces the parsers in openrouter-parse.ts, which still read and validate every answer
// (the schema is the shape the PROMPT asks for, the parsers also read older shapes). Each schema is derived from its prompt's shape and checked
// against the parsers' valid fixtures in tests/unit/openrouter-schema.test.ts. Pure. Wire format and fallback: bot/openrouter.ts.
// Map: JSON_SCHEMA_PURPOSES (what is on), schemaEnabled, SCHEMAS (static ones), brandCopySchema and otherLanguageSchema (built from the call's input).

type Schema = Record<string, unknown>;
const str: Schema = { type: "string" };
const num: Schema = { type: "number" };
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: "object", properties, required, additionalProperties: false });
const list = (items: Schema): Schema => ({ type: "array", items });
const either = (...options: Schema[]): Schema => ({ anyOf: options });

/** The purposes whose answers are asked for as json_schema (the rest stay json_object). Measured on the live menu and copy evals (docs/implementation/ai-onboarding-and-telegram-bot-workflows.md, section 0.1); a purpose is listed only if it showed no loss. */
export const JSON_SCHEMA_PURPOSES: ReadonlySet<string> = new Set<string>(["copy.write"]);

/** The eval-only override MODEL_SCHEMA: "all", "off", or purposes separated by commas; unset means JSON_SCHEMA_PURPOSES. */
export function schemaEnabled(purpose: string | undefined, override?: string): boolean {
  if (!purpose) return false;
  if (override === undefined || override === "") return JSON_SCHEMA_PURPOSES.has(purpose);
  if (override === "off") return false;
  return override === "all" || override.split(",").map((entry) => entry.trim()).includes(purpose);
}

const row: Schema = obj({
  descriptionAr: str, descriptionEn: str,
  sizes: list(obj({ label: str, price: num }, ["label", "price"])),
  options: list(obj({ title: str, multi: { type: "boolean" }, choices: list(obj({ label: str, plus: num }, ["label"])) }, ["choices"])),
  tags: list(str), includes: list(str), facts: list(obj({ label: str, value: str }, ["label", "value"])),
});
/** A group's rows are arrays: names (strings), then the price (a number), then at most one object of extras. */
const menuRow = list(either(str, num, row));

/** The nested groups of the photo step: an entry is an item number or a group of entries (the parser reads six levels; the prompt asks for at most two, so four are allowed). */
function groupEntry(depth: number): Schema {
  if (depth === 0) return str;
  return either(str, obj({ label: str, labelAr: str, children: list(groupEntry(depth - 1)) }, ["label", "labelAr", "children"]));
}

/** Static schemas by purpose. */
export const SCHEMAS: Readonly<Record<string, Schema>> = {
  "bot.new_item": obj({ nameAr: str, nameEn: str, price: num }),
  "bot.split": obj({ parts: list(str) }, ["parts"]),
  "bot.translate": obj({ name: str }, ["name"]),
  "bot.announcement": obj({ text: str }, ["text"]),
  "profile.read": obj({ nameAr: str, nameEn: str, area: str, phone: str, whatsapp: str, address: str, hours: str }),
  "profile.arabic_name": obj({ name: str }, ["name"]),
  "menu.read": obj({ sections: list(obj({ section: obj({ ar: str, en: str }), rows: list(menuRow) }, ["rows"])) }, ["sections"]),
  "menu.addons": obj({ categories: list(obj({ key: str, groups: list(obj({ titleAr: str, titleEn: str, names: list(obj({ ar: str, en: str })) }, ["names"])) }, ["key", "groups"])) }, ["categories"]),
  "copy.descriptions": obj({ items: list(obj({ key: str, ar: str, en: str }, ["key"])) }, ["items"]),
  "photo.group": obj({ groups: list(groupEntry(4)) }, ["groups"]),
  "photo.describe": obj({ description: str }, ["description"]),
  "photo.second_opinion": obj({ choice: { type: "integer" }, confidence: num }, ["choice", "confidence"]),
};

/** The other-language writer's answer {"written":{"<k>": name | {name, description}}} for the entries sent: one key per entry, a bare string for an entry with a name only, an object when it also (or only) has a description
 *  (with `either(str, object)` GLM answered the bare string for every entry and the descriptions were lost, live 2026-12-21). Every key is required, so a decoder cannot stop at {}; the parser still drops what is not in the opposite script. */
export function otherLanguageSchema(entries: ReadonlyArray<{ key: string; name?: unknown; description?: unknown }>): Schema {
  const shape = (entry: { name?: unknown; description?: unknown }): Schema => entry.description ? obj({ ...(entry.name ? { name: str } : {}), description: str }, [...(entry.name ? ["name"] : []), "description"]) : str;
  return obj({ written: obj(Object.fromEntries(entries.map((entry) => [entry.key, shape(entry)])), entries.map((entry) => entry.key)) }, ["written"]);
}

/** The brand writer's answer for this call: one option per tone, each with the About (a heading and a body per language) and the service cards (a title, a description and a button label per language) it was asked for.
 *  What the prompt says each option HAS is required (the About, the cards, every language asked): with them optional a constrained decoder may stop at {"tone":"friendly"} (seen live on Wafer, 2026-12-21). */
export function brandCopySchema(input: { tones: readonly string[]; languages: readonly string[]; about: boolean; services: ReadonlyArray<{ id: string }> }): Schema {
  const perLanguage = (fields: Schema) => Object.fromEntries(input.languages.map((language) => [language, fields]));
  const about = obj(perLanguage(obj({ heading: str, body: str }, ["body"])), [...input.languages]);
  const card = obj({ id: { type: "string", enum: input.services.map((service) => service.id) }, ...perLanguage(obj({ title: str, description: str, actionLabel: str }, ["title", "description"])) }, ["id", ...input.languages]);
  return obj({ options: list(obj({ tone: { type: "string", enum: [...input.tones] }, ...(input.about ? { about } : {}), ...(input.services.length ? { services: list(card) } : {}) },
    ["tone", ...(input.about ? ["about"] : []), ...(input.services.length ? ["services"] : [])])) }, ["options"]);
}
