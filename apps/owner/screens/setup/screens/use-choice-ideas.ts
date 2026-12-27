// Owns what the "choices" screen keeps in this browser (what was unticked or removed, which items were taken out, what the
// writer answered) and asking the writer for the sections no fixed rule knows: once per section, in one request, and only
// when the reader is there. Nothing here is needed to open the menu: the ticked groups are on the items themselves.
import { useCallback, useEffect, useRef, useState } from "react";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { suggestAddOns } from "@/apps/owner/screens/onboarding/api";
import { suggestInput } from "@/apps/owner/screens/onboarding/options";
import { writtenIdeas, ruleIdeas } from "./choice-ideas";
import { choiceSections, type Offered, type Shelf } from "./menu-choices";
import type { Lang } from "./menu-model";

export type ChoiceMarks = {
  off: Record<string, Shelf[]>;
  gone: Record<string, string[]>;
  without: Record<string, string[]>;
  /** Choices with no price the owner said are free (choice-checks.ts `choiceKey`). */
  free: string[];
  /** The writer's ideas by section; a section it was asked about is here, even with none. */
  written: Record<string, Offered[]>;
};

const NONE: ChoiceMarks = { off: {}, gone: {}, without: {}, free: [], written: {} };
const keyOf = (businessId: string, pageId: string) => `nextap.owner.setup.choices.${businessId}.${pageId}`;

export function readChoiceMarks(businessId: string, pageId: string): ChoiceMarks {
  try { return { ...NONE, ...(JSON.parse(localStorage.getItem(keyOf(businessId, pageId)) ?? "null") as Partial<ChoiceMarks> | null) }; }
  catch { return NONE; }
}
function write(businessId: string, pageId: string, change: (marks: ChoiceMarks) => ChoiceMarks): ChoiceMarks {
  const next = change(readChoiceMarks(businessId, pageId));
  try { localStorage.setItem(keyOf(businessId, pageId), JSON.stringify(next)); } catch { /* storage full: the menu itself is saved */ }
  return next;
}

/** One request at a time per page, also across leaving the screen and coming back. */
const asking = new Map<string, Promise<void>>();

export function useChoiceIdeas({ businessId, pageId, menu, language, aiAvailable }: { businessId: string; pageId: string; menu: CatalogDraft | null; language: Lang; aiAvailable: boolean }) {
  const [marks, setMarks] = useState(() => readChoiceMarks(businessId, pageId));
  const [state, setState] = useState<"idle" | "asking" | "failed">("idle");
  const [attempt, setAttempt] = useState(0);
  const tried = useRef(-1);

  const mark = useCallback((change: (marks: ChoiceMarks) => ChoiceMarks) => setMarks(write(businessId, pageId, change)), [businessId, pageId]);

  const unknown = menu ? choiceSections(menu).filter(({ section }) => !ruleIdeas(section.title) && !marks.written[section.id]) : [];
  const wanted = aiAvailable && unknown.length > 0;

  useEffect(() => {
    if (!menu || !wanted || tried.current === attempt) return;
    tried.current = attempt;
    let current = true;
    const done = (next: "idle" | "failed") => { if (current) { setMarks(readChoiceMarks(businessId, pageId)); setState(next); } };
    let request = asking.get(pageId);
    if (!request) {
      const ids = new Set(unknown.map(({ section }) => section.id));
      const input = suggestInput({ categories: menu.categories.filter((section) => ids.has(section.id)), products: menu.products.filter((product) => ids.has(product.categoryIds?.[0] ?? "")) }, language);
      // both languages at once, so nothing has to be written again later
      request = suggestAddOns(businessId, pageId, { ...input, languages: ["ar", "en"] }).then((answer) => {
        write(businessId, pageId, (now) => ({ ...now, written: { ...now.written, ...Object.fromEntries(input.categories.map((entry) => [entry.key, writtenIdeas(answer, entry.key)])) } }));
      }).finally(() => asking.delete(pageId));
      asking.set(pageId, request);
    }
    setState("asking");
    request.then(() => done("idle"), () => done("failed"));
    return () => { current = false; tried.current = -1; };
  }, [wanted, attempt, businessId, pageId]);

  return {
    marks, mark,
    /** What is suggested for a section. */
    ideasFor: (sectionId: string): Offered[] => {
      const section = menu?.categories.find((entry) => entry.id === sectionId);
      return section ? ruleIdeas(section.title) ?? marks.written[sectionId] ?? [] : [];
    },
    /** The writer is at work on this section. */
    asking: (sectionId: string) => state === "asking" && unknown.some(({ section }) => section.id === sectionId),
    failed: (sectionId: string) => state === "failed" && unknown.some(({ section }) => section.id === sectionId),
    retry: () => { setState("idle"); setAttempt((value) => value + 1); },
  };
}
