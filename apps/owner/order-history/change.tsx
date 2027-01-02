// Owns how Sales shows better and worse: the colour follows what it means for the owner, not the direction, so fewer lost
// orders is green and more is red. A sign or an arrow is always beside the colour, so the colour is never the only signal.

/** Green, red, amber for "take a look", and grey for "about the same". */
export type Tone = "good" | "bad" | "watch" | "same";

export const TONE_TEXT: Record<Tone, string> = { good: "text-emerald-700", bad: "text-destructive", watch: "text-amber-700", same: "text-muted-foreground" };
export const TONE_CHIP: Record<Tone, string> = { good: "bg-emerald-50 text-emerald-700", bad: "bg-destructive/10 text-destructive",
  watch: "bg-amber-50 text-amber-800", same: "bg-muted text-muted-foreground" };
export const TONE_DOT: Record<Tone, string> = { good: "bg-emerald-600", bad: "bg-destructive", watch: "bg-amber-500", same: "bg-muted-foreground" };

/** Within this many percent is "about the same"; a fall of this many or more is red, a smaller one amber. */
const SAME = 2, FALL = 10;
export const moneyTone = (percent: number): Tone => Math.abs(percent) <= SAME ? "same" : percent > 0 ? "good" : percent <= -FALL ? "bad" : "watch";

/** A change in one chip: "▲ +EGP 420 · 12%". `up` null draws no arrow. */
export function Chip({ tone, up = null, children }: { tone: Tone; up?: boolean | null; children: React.ReactNode }) {
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1 rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums ${TONE_CHIP[tone]}`} data-tone={tone}>
      {up !== null && <span aria-hidden="true" className="text-[0.65rem]">{up ? "▲" : "▼"}</span>}
      {children}
    </span>
  );
}
