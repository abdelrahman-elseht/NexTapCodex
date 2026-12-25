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

/** The last three have no amount, so they come in this order after the ranked ones. */
const SUGGESTIONS: readonly Suggestion[] = [waiting, stopped, together, quiet, falling, slow, once, price, offer, unsold, busy];

/** What there is to do, the biggest amounts first, and what is not ready yet. */
export function suggest(input: AdviceInput): { list: Advice[]; later: Waiting[] } {
  const found = SUGGESTIONS.map((each) => each(input));
  return { list: found.filter((each): each is Advice => each?.kind === "do").sort((a, b) => b.amount - a.amount),
    later: found.filter((each): each is Waiting => each?.kind === "wait") };
}
