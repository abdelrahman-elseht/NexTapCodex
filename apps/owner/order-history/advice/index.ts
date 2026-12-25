// The suggestions of "What to do". To add one: write its file beside these (a `Suggestion`) and list it here.
import busy from "./busy";
import falling from "./falling";
import offer from "./offer";
import once from "./once";
import price from "./price";
import quiet from "./quiet";
import slow from "./slow";
import stopped from "./stopped";
import together from "./together";
import type { Advice, AdviceInput, Suggestion, Waiting } from "./types";
import unsold from "./unsold";
import waiting from "./waiting";

const SUGGESTIONS: readonly Suggestion[] = [busy, waiting, stopped, together, quiet, falling, slow, once, price, offer, unsold];
/** This many of those with an amount show at first. */
const SHOWN = 4;

/** What there is to do: the line above, the biggest amounts, the others (under "More") and what is not ready yet. */
export function suggest(input: AdviceInput): { above: Advice[]; todo: Advice[]; more: Advice[]; later: Waiting[] } {
  const found = SUGGESTIONS.map((each) => each(input));
  const done = found.filter((each): each is Advice => each?.kind === "do");
  const ranked = done.filter((each) => !each.place).sort((a, b) => b.amount - a.amount);
  return { above: done.filter((each) => each.place === "above"), todo: ranked.slice(0, SHOWN),
    more: [...ranked.slice(SHOWN), ...done.filter((each) => each.place === "more")],
    later: found.filter((each): each is Waiting => each?.kind === "wait") };
}
