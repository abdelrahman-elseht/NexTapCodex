// Owns what the "choices" screen suggests for a section, names only and never a price. A section whose name says its kind
// (coffee, sandwiches, waffles) gets the Worker's fixed list (add-on-rules.ts) on this phone, with no request; a milk in it
// becomes its own "pick one" group. Only the other sections are asked of the writer, by the call today's setup makes, once.
// Pure. Excludes asking and remembering (use-choice-ideas.ts).
import type { CatalogOption, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import type { AddOnSuggestion } from "@/apps/owner/screens/onboarding/api";
import { pickOneTitle } from "@/apps/owner/screens/onboarding/options";
import { ruleAddOns } from "@/workers/phase1-foundation/src/onboarding/add-on-rules";
import { slugOf, type Offered } from "./menu-choices";

const MILK: Localized = { en: "Milk", ar: "الحليب" };
const MILKS: Localized[] = [{ en: "Oat", ar: "شوفان" }, { en: "Almond", ar: "لوز" }];

/** A size must be picked; milk or sugar may be, only one; anything else is as many as wanted. */
function offered(title: Partial<Localized>, values: Array<Partial<Localized>>): Offered {
  const words = `${title.en ?? ""} ${title.ar ?? ""}`;
  const slug = slugOf(title);
  const size = /\bsizes?\b|حجم|مقاس/iu.test(words);
  const group: CatalogOption = {
    id: `idea-${slug}`, title, values,
    ...(size ? { selection: "single" as const, required: true } : { selection: "multi" as const, max: pickOneTitle(words) ? 1 : Math.min(values.length, 20), required: false }),
  };
  return { slug, group };
}

/** The fixed suggestions for a section of a known kind, or null when no rule knows its name. */
export function ruleIdeas(title: Partial<Localized>): Offered[] | null {
  const groups = ruleAddOns(`${title.en ?? ""} ${title.ar ?? ""}`);
  if (!groups) return null;
  return groups.flatMap((group) => {
    const milk = group.names.some((name) => name.en === "Oat milk");
    const rest = group.names.filter((name) => name.en !== "Oat milk");
    return [...(milk ? [offered(MILK, MILKS)] : []), ...(rest.length ? [offered({ en: group.titleEn ?? "Extras", ar: group.titleAr ?? "إضافات" }, rest.map((name) => ({ ...name })))] : [])];
  });
}

/** The writer's answer for one section, as it is offered. */
export function writtenIdeas(suggestions: readonly AddOnSuggestion[], sectionId: string): Offered[] {
  return suggestions.filter((entry) => entry.categoryKey === sectionId).map((entry) => offered(entry.group.title, entry.group.values));
}
