// Owns walking one photo down the tree of small questions (photo-groups.ts): at each level d1 sees at most MAX_OPTIONS labelled choices plus "none of
// these", each level is gated with the default 0.85 / 0.2, and a photo is placed `auto` only when every level decided. At the first undecided level with
// two or three candidates, the vision text model describes the photo in a few words (no guessed name) and the description is matched to the candidates'
// labels by their distinctive words, or by one text-only closed question over those labels; still undecided, the walk goes on greedily only to suggest
// (never `auto`). An item the walk decided among look-alikes (it sat inside a group) or only the description picked is then checked by one more d1 question over the
// photo ("Does the photo show <its look>?", `verifyItem`): `auto` only on a decided yes; a decided no demotes it; "not sure" calls the description (GLM) as the last resort.
// An item decided at the top level alone has no look-alike and needs no check. Pure apart from the `ask` calls the caller supplies; excludes building the tree and the batch (product-photos.ts).
import { gate, type ClosedAnswer, type ClosedQuestion } from "../bot/models";
import { leaves, optionId, type PhotoNode } from "./photo-groups";

export const NONE = "none";
/** The walk's questions: the photo with them, and the text-only questions about its description. A missing function is that fallback unavailable; null is the model down. */
export interface TreeAsk {
  photo(questions: ClosedQuestion[]): Promise<ClosedAnswer[] | null>;
  description?(): Promise<string | null>;
  text?(text: string, questions: ClosedQuestion[]): Promise<ClosedAnswer[] | null>;
}
export type TreeOutcome =
  | { kind: "item"; id: string; /** The decided probabilities multiplied. */ confidence: number; /** It sat inside a group of look-alikes. */ lookalike: boolean; /** Only the description decided it (d1 did not). */ viaDescription: boolean; /** Likely look-alikes, best first. */ others: string[] }
  | { kind: "none" }
  | { kind: "suggest"; best?: { id: string; confidence: number }; ids: string[] };

/** Inside a picked group the siblings differ only in flavour, topping or filling, where live d1 was confidently wrong (a Spanish latte photo as "Cappuccino" at 0.89),
 * so those levels are gated tighter than the default 0.85 / 0.2: a stricter gate only turns an `auto` into a `suggested`. */
export const SIBLING_GATE = { minConfidence: 0.9, minMargin: 0.3 } as const;

/** One level's question: the siblings' labels and "none of these". `parent` is the group already picked (its short name is in the prompt). */
export function levelQuestion(nodes: readonly PhotoNode[], subject: string, parent?: PhotoNode): ClosedQuestion {
  return { id: parent ? `pick:${parent.id}` : "pick", ...(parent ? { gate: SIBLING_GATE } : {}), options: [...nodes.map((node) => ({ id: optionId(node), label: node.label })), { id: NONE, label: "none of these" }],
    prompt: parent ? `The photo shows ${parent.short}. Which one exactly does it show?` : `Which ${subject} does the photo show?` };
}

const stem = (word: string) => word.length > 4 && word.endsWith("ies") ? `${word.slice(0, -3)}y` : word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
const STOP = new Set(["the", "with", "and", "for", "that", "has", "its", "are", "some", "photo", "image", "plate", "served", "topped"]);
/** What a describer says for a topping that the menu names by brand. */
const SAME_LOOK: Record<string, string[]> = { nutella: ["hazelnut"], kinder: ["bueno"], lotus: ["biscoff", "speculoos"], pistachio: ["green"] };
const tokens = (text: string) => new Set(text.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2 && !STOP.has(word)).map(stem));

/** The option whose own words (those no other option has) the description mentions, when no other option's own word is mentioned; else null. */
export function matchDescription(description: string, options: ReadonlyArray<{ id: string; text: string }>): string | null {
  const own = options.map((option) => tokens(`${option.text} ${option.text.toLowerCase().split(/[^a-z]+/).flatMap((word) => SAME_LOOK[word] ?? []).join(" ")}`));
  const said = tokens(description);
  const scores = options.map((_, index) => [...own[index]!].filter((word) => said.has(word) && own.every((other, otherIndex) => otherIndex === index || !other.has(word))).length);
  const best = Math.max(...scores);
  return best >= 1 && scores.filter((score) => score > 0).length === 1 ? options[scores.indexOf(best)]!.id : null;
}

const rankedOf = (question: ClosedQuestion, answer: ClosedAnswer | undefined) => {
  const listed = new Set(question.options.map((option) => option.id));
  return [...(answer?.ranked ?? [])].filter((entry) => listed.has(entry.optionId) && Number.isFinite(entry.confidence)).sort((a, b) => b.confidence - a.confidence);
};

/** `answer`: d1's answer to `question` (the root level, asked in the photo's first call). */
export async function resolveTree(root: readonly PhotoNode[], question: ClosedQuestion, answer: ClosedAnswer | undefined, ask: TreeAsk, subject: string): Promise<TreeOutcome> {
  let level: readonly PhotoNode[] = root, parent: PhotoNode | undefined, current = question, given = answer;
  let auto = true, path = 1, described: string | null | undefined, viaDescription = false;
  const descend = async (group: Extract<PhotoNode, { kind: "group" }>): Promise<boolean> => {
    const next = levelQuestion(group.children, subject, group);
    const answers = await ask.photo([next]);
    if (!answers) return false;
    level = group.children; parent = group; current = next; given = answers.find((entry) => entry.questionId === next.id);
    return true;
  };
  /** The items of the current level, then of the picked group, the likeliest first (at most `max`). */
  const nearby = (ranked: ReadonlyArray<{ optionId: string }>, max = 3): string[] => {
    const byOption = new Map(level.map((node) => [optionId(node), node]));
    const ids: string[] = [];
    const add = (id: string | undefined) => { if (id && ids.length < max && !ids.includes(id)) ids.push(id); };
    for (const entry of ranked) { const node = byOption.get(entry.optionId); if (node?.kind === "item") add(node.id); }
    for (const node of level) if (node.kind === "item") add(node.id);
    for (const id of parent ? leaves(parent) : []) add(id);
    return ids;
  };
  const stop = (ranked: ReadonlyArray<{ optionId: string }>, best?: { id: string; confidence: number }): TreeOutcome => ({ kind: "suggest", ...(best ? { best } : {}), ids: nearby(ranked) });
  for (;;) {
    const byOption = new Map(level.map((node) => [optionId(node), node]));
    const ranked = rankedOf(current, given);
    const verdict = gate(current, given);
    if (auto) {
      let picked: PhotoNode | undefined;
      if (verdict.decided) {
        if (verdict.optionId === NONE) return { kind: "none" };
        picked = byOption.get(verdict.optionId);
        path *= ranked[0]?.confidence ?? 1;
      } else {
        const candidates = ranked.filter((entry) => entry.optionId !== NONE && entry.confidence >= 0.2).slice(0, 3).flatMap((entry) => byOption.get(entry.optionId) ?? []);
        if (candidates.length >= 2 && ask.description) {
          described ??= await ask.description();
          const hit = described ? matchDescription(described, candidates.map((node) => ({ id: optionId(node), text: node.label }))) : null;
          picked = hit ? byOption.get(hit) : undefined;
          viaDescription = Boolean(picked);
          if (!picked && described && ask.text) {
            const asked: ClosedQuestion = { id: "described", prompt: "Which of these does the description of the photo match?", options: [...candidates.map((node) => ({ id: optionId(node), label: node.label })), { id: NONE, label: "none of these" }] };
            const reply = await ask.text(`Description of the photo: ${described}`, [asked]);
            const second = reply ? gate(asked, reply.find((entry) => entry.questionId === asked.id)) : undefined;
            if (second?.decided) { picked = byOption.get(second.optionId); viaDescription = Boolean(picked); }
          }
        }
      }
      if (picked?.kind === "item") return { kind: "item", id: picked.id, confidence: viaDescription ? Math.min(path, 0.5) : path, lookalike: parent !== undefined, viaDescription, others: nearby(ranked, 4).filter((id) => id !== picked.id).slice(0, 3) };
      if (picked) { if (await descend(picked)) continue; return stop([]); }
      auto = false;
    }
    // From the first undecided level the walk only suggests: the likeliest option each level, the confidences multiplied.
    const top = ranked[0], node = top ? byOption.get(top.optionId) : undefined;
    if (!top || !node) return stop(ranked);
    path *= top.confidence;
    if (node.kind === "item") return stop(ranked, { id: node.id, confidence: path });
    if (!(await descend(node))) return stop([]);
  }
}

/** The check's own gate: a yes is a yes/no/unsure answer, so its probability runs lower than a choice among many (live 2026-12-20: a right pick got yes 0.83, a wrong one no 0.54), and the wide margin keeps "not sure" from passing. */
export const CHECK_GATE = { minConfidence: 0.75, minMargin: 0.5 } as const;
/** The check question: one yes / no / not sure about the picked item's look. */
export const CHECK_YES = "yes", CHECK_NO = "no", CHECK_UNSURE = "not_sure";
export function checkQuestion(look: string): ClosedQuestion {
  return { id: "check", gate: CHECK_GATE, prompt: `Does the photo show this: ${look}?`,
    options: [{ id: CHECK_YES, label: "yes, it shows this" }, { id: CHECK_NO, label: "no, it shows something else" }, { id: CHECK_UNSURE, label: "not sure" }] };
}

/** `confirmed`: the check said yes (or, on "not sure", the description named this item); `rejected`: it said no; `open`: undecided (the item stays a suggestion). */
export type Verdict = "confirmed" | "rejected" | "open";
/** Checks a decided pick with one more d1 call over the photo; only on "not sure" (and only when the description did not already decide the pick) the description is called as the last resort. `texts(id)` is the item's name with its look. */
export async function verifyItem(pick: { id: string; look: string; viaDescription: boolean; others: readonly string[] }, texts: (id: string) => string, ask: TreeAsk): Promise<Verdict> {
  const question = checkQuestion(pick.look);
  const answers = await ask.photo([question]);
  if (!answers) return "open";
  const verdict = gate(question, answers.find((entry) => entry.questionId === question.id));
  if (verdict.decided && verdict.optionId === CHECK_YES) return "confirmed";
  if (verdict.decided && verdict.optionId === CHECK_NO) return "rejected";
  if (pick.viaDescription || !ask.description) return "open";
  const said = await ask.description();
  if (!said) return "open";
  const options = [pick.id, ...pick.others].slice(0, 4).map((id) => ({ id, text: texts(id) }));
  if (matchDescription(said, options) === pick.id) return "confirmed";
  if (!ask.text) return "open";
  const asked: ClosedQuestion = { id: "described", prompt: "Which of these does the description of the photo match?", options: [...options.map((option) => ({ id: option.id, label: option.text })), { id: NONE, label: "none of these" }] };
  const reply = await ask.text(`Description of the photo: ${said}`, [asked]);
  const second = reply ? gate(asked, reply.find((entry) => entry.questionId === asked.id)) : undefined;
  return second?.decided && second.optionId === pick.id ? "confirmed" : "open";
}
