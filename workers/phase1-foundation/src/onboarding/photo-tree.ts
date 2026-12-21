// Owns walking one photo down the tree of small questions (photo-groups.ts): at each level d1 sees at most MAX_OPTIONS labelled choices plus "none of
// these", each level is gated with the default 0.85 / 0.2, and a photo is placed `auto` only when every level decided. At the first undecided level with
// two or three candidates, the vision text model describes the photo in a few words (no guessed name) and the description is matched to the candidates'
// labels by their distinctive words, or by one text-only closed question over those labels; still undecided, the walk goes on greedily only to suggest
// (never `auto`). A walk that ends undecided reports the group it ended in, for the batch's elimination round (`eliminationQuestion`: the items of that group not yet
// given a photo, asked again alone). Pure apart from the `ask` calls the caller supplies; excludes building the tree and the batch (product-photos.ts).
import { gate, type ClosedAnswer, type ClosedQuestion } from "../bot/models";
import { leaves, optionId, type PhotoNode } from "./photo-groups";

export const NONE = "none";
/** Inside a group: "this kind of dish, but I can't tell which one" (owner idea 2026-12-21: a Basque cheesecake with no topping to see was "none" under two sure
 *  levels and lost every candidate). Never `auto`: the walk stops there and offers the group's items. "none of these" there means a different dish. */
export const CANNOT_TELL = "cannot_tell";
/** The walk's questions: the photo with them, and the text-only questions about its description. A missing function is that fallback unavailable; null is the model down. */
export interface TreeAsk {
  photo(questions: ClosedQuestion[]): Promise<ClosedAnswer[] | null>;
  description?(): Promise<string | null>;
  text?(text: string, questions: ClosedQuestion[]): Promise<ClosedAnswer[] | null>;
}
export type TreeOutcome =
  | { kind: "item"; id: string; /** The decided probabilities multiplied. */ confidence: number; /** Likely look-alikes, best first. */ others: string[] }
  | { kind: "none" }
  | { kind: "suggest"; best?: { id: string; confidence: number }; ids: string[]; /** The items of the last level d1 gave at least CONTENDER_MIN: the only ones the elimination round may pick. */ contenders: string[]; /** The group the walk ended in (its last answer pointed into it); absent when it never entered one. */ group?: Extract<PhotoNode, { kind: "group" }>;
      /** The last level (the item's own siblings) was decided for this item although a level above it was not (eval59 run 3, 2026-12-21: Cheese Cake 0.98, Mocha 0.93 to 0.98, Strawberry Waffle 0.94 to 0.96 under an
       *  undecided top level). Not `auto` by itself: the batch makes it `auto` when an independent check agrees (product-photos.ts). */ leaf?: { id: string; confidence: number };
      /** The runner-up group's likeliest items (at most RIVAL_ITEMS): look-alikes that sit in another group (Latte against Cappuccino and Flat White), offered to the second opinion. */ rivals?: string[];
      /** The likeliest item d1 named at the last level it was asked, with that level's own confidence (not multiplied): a second photo of an item that already has one is
       *  checked with the same-dish question when this is that item at 0.8 or more (eval59: French Toast and Molten at 0.99 were never checked). */ top?: { id: string; confidence: number } };

/** Inside a picked group the siblings differ only in flavour, topping or filling, where live d1 was confidently wrong (a Spanish latte photo as "Cappuccino" at 0.89),
 * so those levels are gated tighter than the default 0.85 / 0.2: a stricter gate only turns an `auto` into a `suggested`. */
/** A runner-up group is asked about only when it is at least this likely. */
/** eval59 runs 18 and 19: Cappuccino's group at 0.17 (IMG_0009) and Cheese Cake's at 0.13 (IMG_0047) under 0.2 were never asked; the question rides in the same call. */
const RIVAL_MIN = 0.12;
/** Items taken from the runner-up group's answer (eval59 run 3: Cappuccino was the runner-up group's second item at 0.11 behind Flat White, and never offered). */
const RIVAL_ITEMS = 3;
/** An item d1 gave at least this much at the last level it was asked is a contender for the elimination round. */
const CONTENDER_MIN = 0.1;
/** A level where "none of these" leads but under this is not a rejection: the walk goes on into the best real option, only to offer its items as candidates (the confidences multiplied keep it from being suggested). */
const NONE_SOFT = 0.6;
/** At the root, "none of these" that is under this many times the best real option is not a rejection either (held-out HO_0026: a honey cake at none 0.71 against its
 *  cake group at 0.23 lost every candidate). A decoy's "none" leads far more (0.9 and over against under 0.05). The walk then only offers candidates, with no contenders
 *  for the elimination round, so a photo of something else never becomes a suggestion that way. */
const NONE_ROOT_TIMES = 4;
/** Every level also decides on a clear lead (QuestionGate.relative): 0.7 or more and three times the runner-up. Re-scoring the traced eval59 runs 3 to 17
 *  (scripts/photo-eval/rescore.mjs) and 40 held-out photos: 21 and 12 photos placed by the walk instead of 12 and 6, none wrong. The owner's "0.7, or four times"
 *  (also with floors: 0.7 and twice, or 0.4 and four times) put a Nutella waffle (IMG_0008) on Strawberry Waffle in two runs, and 0.6 with twice put Macchiatos
 *  (0005, 0059) on Spanish Latte. */
export const RELATIVE_GATE = [{ floor: 0.7, times: 3 }] as const;
export const TOP_GATE = { minConfidence: 0.85, minMargin: 0.2, relative: RELATIVE_GATE, fixedOnly: [NONE] } as const;
export const SIBLING_GATE = { minConfidence: 0.9, minMargin: 0.3, relative: RELATIVE_GATE, fixedOnly: [NONE], notRivals: [CANNOT_TELL] } as const;

/** One level's question: the siblings' labels and "none of these". `parent` is the group already picked (its short name is in the prompt). */
export function levelQuestion(nodes: readonly PhotoNode[], subject: string, parent?: PhotoNode): ClosedQuestion {
  const ends = parent ? [{ id: CANNOT_TELL, label: `${parent.short}, but I can't tell which one (its flavour, topping or filling isn't visible)` }, { id: NONE, label: `not ${parent.short}: a different dish or drink` }]
    : [{ id: NONE, label: "none of these" }];
  return { id: parent ? `pick:${parent.id}` : "pick", gate: parent ? SIBLING_GATE : TOP_GATE, options: [...nodes.map((node) => ({ id: optionId(node), label: node.label })), ...ends],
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
  let level: readonly PhotoNode[] = root, parent: Extract<PhotoNode, { kind: "group" }> | undefined, current = question, given = answer;
  let rivalAsked = false, noneLed = false, auto = true, path = 1, described: string | null | undefined, viaDescription = false;
  /** The runner-up group's likeliest item, asked in the same call as the top group's level when the walk first stops being sure (only to offer it as a candidate). */
  let rival: string[] = [];
  /** The runner-up group's item when its own question decided it (its gate, as any level inside a group): suggested first when the walk's own group decides nothing
   *  (eval59 run 22: IMG_0047's rival answered Cheese Cake 0.96 with a clear lead, and the photo still ended with no match). Never auto from here. */
  let rivalPick: { id: string; confidence: number } | undefined;
  const descend = async (group: Extract<PhotoNode, { kind: "group" }>, runnerUp?: Extract<PhotoNode, { kind: "group" }>): Promise<boolean> => {
    const next = levelQuestion(group.children, subject, group);
    const other = runnerUp ? { ...levelQuestion(runnerUp.children, subject, runnerUp), id: `rival:${runnerUp.id}` } : undefined;
    const answers = await ask.photo(other ? [next, other] : [next]);
    if (!answers) return false;
    if (other) {
      rival = rankedOf(other, answers.find((entry) => entry.questionId === other.id)).filter((entry) => entry.optionId.startsWith("item:")).slice(0, RIVAL_ITEMS)
        .flatMap((entry) => { const node = runnerUp!.children.find((child) => optionId(child) === entry.optionId); return node ? [node.id] : []; });
      const said = answers.find((entry) => entry.questionId === other.id), sure = gate(other, said);
      const node = sure.decided ? runnerUp!.children.find((child) => child.kind === "item" && optionId(child) === sure.optionId) : undefined;
      if (node) rivalPick = { id: node.id, confidence: rankedOf(other, said)[0]?.confidence ?? 0 };
    }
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
    return max > 3 ? ids : [...new Set([...ids.slice(0, 2), ...rival.slice(0, 1), ...ids.slice(2)])].slice(0, max);
  };
  const topOf = (ranked: ReadonlyArray<{ optionId: string; confidence?: number }>) => { const first = ranked.find((entry) => level.some((node) => node.kind === "item" && optionId(node) === entry.optionId));
    const node = first && level.find((candidate) => optionId(candidate) === first.optionId); return node && first.confidence !== undefined ? { top: { id: node.id, confidence: first.confidence } } : {}; };
  const stop = (ranked: ReadonlyArray<{ optionId: string; confidence?: number }>, own?: { id: string; confidence: number }, leaf?: { id: string; confidence: number }): TreeOutcome => {
    const best = !leaf && !noneLed && rivalPick && (!own || own.confidence < rivalPick.confidence) ? rivalPick : own;
    return { kind: "suggest", ...(best ? { best } : {}), ...(leaf ? { leaf } : {}), ...(rival.length ? { rivals: [...rival] } : {}), ...topOf(ranked), ids: nearby(ranked),
    contenders: noneLed ? [] : ranked.flatMap((entry) => { const node = level.find((candidate) => optionId(candidate) === entry.optionId); return node?.kind === "item" && (entry.confidence ?? 0) >= CONTENDER_MIN ? [node.id] : []; }), ...(parent ? { group: parent } : {}) };
  };
  for (;;) {
    const byOption = new Map(level.map((node) => [optionId(node), node]));
    const ranked = rankedOf(current, given);
    const verdict = gate(current, given);
    if (auto) {
      let picked: PhotoNode | undefined;
      if (verdict.decided) {
        // inside a group, a sure "none" or "can't tell which" keeps the group's items as candidates (the levels above were sure); never `auto`
        if (verdict.optionId === NONE) return parent ? stop(ranked) : { kind: "none" };
        if (verdict.optionId === CANNOT_TELL) return stop(ranked);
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
      // A pick that rests on the description is only a suggestion (the batch's second opinion may confirm it): matching words is weaker evidence than a decided answer.
      // after a description pick higher up, an item level d1 decided itself still counts as its decided last level (eval59: French Toast 0.99 lost it)
      const ownLevel = verdict.decided && picked?.kind === "item" && verdict.optionId === optionId(picked) ? { id: picked.id, confidence: ranked[0]?.confidence ?? 0 } : undefined;
      if (picked?.kind === "item") return viaDescription ? stop(ranked, { id: picked.id, confidence: Math.min(path, 0.5) }, ownLevel) : { kind: "item", id: picked.id, confidence: path, others: nearby(ranked, 4).filter((id) => id !== picked.id).slice(0, 3) };
      if (picked) {
        // a close second group is asked about in the same call even when this level decided, so its items can be offered (eval59 runs 14 and 15: Cappuccino and Flat White
        // under a sure latte family with their own group at 0.20 to 0.41, Cheese Cake under the other cake group at 0.25, never among the candidates)
        const runnerUp = !rivalAsked && picked.kind === "group" ? ranked.find((entry) => entry.optionId !== optionId(picked!) && byOption.get(entry.optionId)?.kind === "group" && entry.confidence >= RIVAL_MIN) : undefined;
        const rivalGroup = runnerUp ? byOption.get(runnerUp.optionId) : undefined;
        if (rivalGroup) rivalAsked = true;
        if (await descend(picked, rivalGroup?.kind === "group" ? rivalGroup : undefined)) continue;
        return stop([]);
      }
      auto = false;
    }
    // From the first undecided level the walk only suggests: the likeliest option each level, the confidences multiplied.
    // Inside a group "none" never ends the suggestion walk (held-out HO_0032: a strawberry waffle ended at none 0.73 with only the group's other waffles offered,
    // its own subgroup at 0.25 never walked); "can't tell which" ends it with the group's items.
    const firstReal = ranked.find((entry) => entry.optionId !== NONE && entry.optionId !== CANNOT_TELL);
    const softRoot = !parent && ranked[0]?.optionId === NONE && ranked[0].confidence >= NONE_SOFT && firstReal !== undefined && ranked[0].confidence < NONE_ROOT_TIMES * firstReal.confidence;
    if (softRoot) noneLed = true;
    const live = ranked[0]?.optionId === NONE && (ranked[0].confidence < NONE_SOFT || parent || softRoot) ? ranked.slice(1) : ranked;
    const top = live[0], node = top ? byOption.get(top.optionId) : undefined;
    if (!top || !node) return stop(ranked);
    path *= top.confidence;
    // the item's own level decided for it (its gate, tighter inside a group), though a level above was not
    if (node.kind === "item") return stop(ranked, { id: node.id, confidence: path }, verdict.decided && verdict.optionId === top.optionId ? { id: node.id, confidence: top.confidence } : undefined);
    // The first level that is not sure: a close second group is asked about in the same call, so its likeliest item can be offered too.
    // the best other group, whatever sits between (eval59 IMG_0032: "none" ranked between the latte family and m1 at 0.28, so m1 was never asked)
    const closest = !rivalAsked ? live.slice(1).find((entry) => byOption.get(entry.optionId)?.kind === "group" && entry.confidence >= RIVAL_MIN) : undefined;
    const second = closest ? byOption.get(closest.optionId) : undefined;
    rivalAsked = true;
    if (!(await descend(node, second?.kind === "group" ? second : undefined))) return stop([]);
  }
}

/** The elimination round's question for one undecided photo: the items of its group that no photo has taken yet (1 to 4), asked alone, or the one left against "none of these".
 * Gated like any level inside a group (SIBLING_GATE, without the clear-lead rule). `group` is the group the photo's walk ended in. */
export function eliminationQuestion(group: Extract<PhotoNode, { kind: "group" }>, left: readonly string[], subject: string): ClosedQuestion {
  const nodes = group.children.flatMap(function items(node): PhotoNode[] { return node.kind === "item" ? (left.includes(node.id) ? [node] : []) : node.children.flatMap(items); });
  const base = levelQuestion(nodes, subject, group);
  // the clear-lead rule was measured on the walk's levels only: the elimination round keeps the fixed gate
  // and its options as before the walk's "can't tell which" (the items left and "none of these")
  return { ...base, id: `left:${group.id}`, gate: { minConfidence: SIBLING_GATE.minConfidence, minMargin: SIBLING_GATE.minMargin },
    options: [...nodes.map((node) => ({ id: optionId(node), label: node.label })), { id: NONE, label: "none of these" }], prompt: nodes.length === 1 ? `The photo shows ${group.short}. Does it show ${nodes[0]!.label}?` : `The photo shows ${group.short}. Which one exactly does it show? Only these are left.` };
}
