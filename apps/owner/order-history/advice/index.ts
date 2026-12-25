// The suggestions of "What to do". To add one: write its file beside these (a `Suggestion`) and list it here.
import quiet from "./quiet";
import stopped from "./stopped";
import together from "./together";
import type { Advice, AdviceInput, Suggestion, Waiting } from "./types";
import waiting from "./waiting";

const SUGGESTIONS: readonly Suggestion[] = [waiting, stopped, together, quiet];

/** What there is to do, the most valuable first, and what is not ready yet. */
export function suggest(input: AdviceInput): { todo: Advice[]; later: Waiting[] } {
  const found = SUGGESTIONS.map((each) => each(input));
  return { todo: found.filter((each): each is Advice => each?.kind === "do").sort((a, b) => b.amount - a.amount),
    later: found.filter((each): each is Waiting => each?.kind === "wait") };
}
