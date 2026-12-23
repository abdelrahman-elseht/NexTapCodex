// Owns the three template options of the brand assistant's step 1 (owner request 2026-12-20, colour first): the closest colour match always
// comes first, then the templates the decision model picked for mood among the colour candidates, then the next closest by colour. The fourth
// way, "choose another", is always offered and leads to the full template list; it is a flag, not an id. Pure: no model call here (brand.ts
// asks d1 only about the candidates). Excludes the ranking itself (template-rank.ts).
export const TEMPLATE_CANDIDATES = 6;
export const TEMPLATE_OPTIONS = 3;

/** What step 1 says about the template choice. `colour`: the options come from the logo's colours (candidates are the closest by colour, `closest` is options[0]);
 * `look`: no logo colours, so the decision model's picks over all templates are all there is (as before the colour ranking). `chooseAnother` is always true:
 * the owner app shows a "choose another" option that opens the full template list. */
export interface TemplateChoice { source: "colour" | "look"; closest: string | null; candidates: string[]; chooseAnother: true }

/** Up to three template ids. With colour `candidates` (closest first): the closest, then the mood ids that are candidates (invalid and repeated ids ignored, d1's order),
 * then the rest of the candidates in colour order. Without candidates: the mood ids that are real templates (`known`), deduplicated, at most three, possibly none. */
export function templateOptions(input: { candidates: readonly string[]; mood: readonly string[]; known: ReadonlySet<string> }): string[] {
  const out: string[] = [];
  const add = (id: string) => { if (out.length < TEMPLATE_OPTIONS && !out.includes(id)) out.push(id); };
  if (!input.candidates.length) { for (const id of input.mood) if (input.known.has(id)) add(id); return out; }
  add(input.candidates[0]!);
  for (const id of input.mood) if (input.candidates.includes(id)) add(id);
  for (const id of input.candidates) add(id);
  return out;
}
