// Owns making one row of a dish that a reading holds more than once (printed on two menu pages): the same name in the same
// section. Nothing printed is lost: the choices and words of both are put together, and two different prices are marked for
// the owner to check. Pure; menu-model.ts `takeReading` uses it.
import type { KeptAddOn } from "@/apps/owner/screens/onboarding/menu-parts";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import type { MenuRead } from "@/apps/owner/screens/live-editor/editors/catalog-import";
import { readHundredths } from "@/apps/owner/number-text";
import { CATALOG_OPTIONS_MAX_BYTES, catalogOptionsBytes } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { foldWords, sectionParts } from "@/workers/phase1-foundation/src/onboarding/section-names";

type Row = MenuRead["rows"][number];
type Group = NonNullable<Row["options"]>[number];
type Text = { en?: string | undefined; ar?: string | undefined };

const folded = (text: string | undefined) => foldWords(text ?? "").join(" ");
const same = (a: string | undefined, b: string | undefined) => folded(a) !== "" && folded(a) === folded(b);
const sameText = (a: Text, b: Text) => same(a.en, b.en) || same(a.ar, b.ar);
const sameSection = (a: string, b: string) => folded(a) === folded(b) || sameText(sectionParts(a), sectionParts(b));
const sameDish = (a: Row, b: Row) => sameSection(a.values.section ?? "", b.values.section ?? "")
  && sameText({ en: a.values["name EN"], ar: a.values["name AR"] }, { en: b.values["name EN"], ar: b.values["name AR"] });

/** A choice is a word, a word in two languages, or either of them under `label`. */
function labelOf(value: Group["values"][number]): Text {
  const label = typeof value === "object" && "label" in value ? value.label : value;
  return typeof label === "string" ? { en: label, ar: label } : label;
}

const choices = (row: Row) => (row.options ?? []).reduce((count, group) => count + group.values.length, 0);

/** Every group and every choice of both; a choice both print is kept once, as `base` has it. */
function together(base: readonly Group[], other: readonly Group[]): Group[] {
  const out = [...base];
  for (const group of other) {
    const at = out.findIndex((own) => sameText(own.title, group.title));
    if (at < 0) {
      let id = group.id;
      for (let next = 2; out.some((own) => own.id === id); next += 1) id = `${group.id}-${next}`;
      out.push({ ...group, id });
      continue;
    }
    const own = out[at]!;
    const values = [...own.values, ...group.values.filter((value) => !own.values.some((held) => sameText(labelOf(held), labelOf(value))))];
    // "pick any" stays "pick any" when choices join it
    out[at] = { ...own, values, ...(own.selection === "multi" && own.max === own.values.length ? { max: Math.min(20, values.length) } : {}) };
  }
  return out;
}

/** The two as one row, or null when their choices would not fit on one item. */
function joined(first: Row, second: Row): Row | null {
  // the one with more choices leads: its price is the one its choices are counted from
  const [base, other] = choices(second) > choices(first) ? [second, first] : [first, second];
  const options = together(base.options ?? [], other.options ?? []);
  if (catalogOptionsBytes(options) > CATALOG_OPTIONS_MAX_BYTES) return null;
  const values = { ...base.values };
  const aiWritten = new Set(base.aiWritten ?? []);
  for (const [column, value] of Object.entries(other.values) as Array<[keyof Row["values"], string]>) {
    if (values[column]?.trim() || !value.trim()) continue;
    values[column] = value;
    if (other.aiWritten?.includes(column)) aiWritten.add(column);
  }
  const unsure = new Set([...(base.unsure ?? []), ...(other.unsure ?? [])]);
  const [mine, theirs] = [readHundredths(base.values.price ?? ""), readHundredths(other.values.price ?? "")];
  if (typeof mine === "number" && typeof theirs === "number" && mine !== theirs) unsure.add("price");
  const details = base.details ?? other.details;
  return { ...base, values, ...(options.length ? { options } : {}), ...(details ? { details } : {}), unsure: [...unsure], aiWritten: [...aiWritten] };
}

const namesIn = (row: Row): Text => ({ en: row.values["name EN"], ar: row.values["name AR"] });
/** One printed choice of one dish, so a page read again offers nothing twice. */
const choiceKey = (row: Row, value: Group["values"][number]) => `${folded(row.values["name EN"] || row.values["name AR"])}#${folded(labelOf(value).en || labelOf(value).ar)}`;
export const choiceKeys = (rows: readonly Row[]) => rows.flatMap((row) => (row.options ?? []).flatMap((group) => group.values.map((value) => choiceKey(row, value))));

/** What the rows of a dish the menu already holds print that it does not have and was not read before (`before`): a later
 *  page's new size or extra. It goes to the "choices" screen for the owner to tick, not onto the item by itself. */
export function laterChoices(products: readonly CatalogProduct[], rows: readonly Row[], before: ReadonlySet<string>): KeptAddOn[] {
  return rows.flatMap((row) => {
    const dish = products.find((product) => sameText(product.title, namesIn(row)));
    const held = (dish?.options ?? []).flatMap((group) => group.values.map(labelOf));
    const section = row.values.section?.trim();
    return (row.options ?? []).flatMap((group): KeptAddOn[] => {
      const values = group.values.filter((value) => !before.has(choiceKey(row, value)) && !held.some((label) => sameText(label, labelOf(value))));
      if (!values.length) return [];
      const unpriced = values.some((value) => !(typeof value === "object" && "priceMinorDelta" in value));
      return [{ group: { ...group, values }, sections: section ? [section] : [], suggested: true, needsPrice: unpriced, ...(dish ? { dishes: [dish.title] } : {}) }];
    });
  });
}

/** The rows in their order, one for each dish, each with the rows it was made of. */
export function mergeRepeats(rows: readonly Row[]): Array<{ row: Row; from: Row[] }> {
  const out: Array<{ row: Row; from: Row[] }> = [];
  for (const row of rows) {
    const at = out.findIndex((entry) => sameDish(entry.row, row));
    const one = at < 0 ? null : joined(out[at]!.row, row);
    if (one) out[at] = { row: one, from: [...out[at]!.from, row] };
    else out.push({ row, from: [row] });
  }
  return out;
}
