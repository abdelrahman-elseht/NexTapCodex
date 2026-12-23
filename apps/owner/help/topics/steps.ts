// Short builders for the steps of the team, stamps and pager lessons, so their files hold the words and little else.
import type { Anchor } from "../anchors";
import type { Step, StepKind, Words } from "../types";

export const w = (en: string, ar: string): Words => ({ en, ar });

/** One step; its name in the list is also the short one in the bar. */
export const step = (kind: StepKind, anchor: Anchor, name: Words, say: Words, more: Partial<Step> = {}): Step =>
  ({ kind, anchor, title: name, short: name, say, ...more });

/** Opens a screen from the side menu (its button first on a phone). Done when `appears` is there. */
export const go = (screen: string, appears: Anchor, name: Words, say: Words, more: Partial<Step> = {}): Step =>
  step("see", `nav.${screen}` as Anchor, name, say, {
    appears, opens: screen, via: { anchor: "nav.menu", say: w("Tap the menu button.", "دوس على زرار القايمة.") }, ...more,
  });

/** What a `done` step says while the app saves, and when it could not. */
export const saving = {
  busy: { say: w("Wait a moment.", "استنى لحظة."), note: w("Saving now", "بيتحفظ دلوقتي"), short: w("Saving…", "بيتحفظ…") },
  failed: w("Not saved. Read why, then try again.", "متحفظش. اقرا السبب وحاول تاني."),
};

/** The ending of a job that works as soon as it is saved. */
export const worksNow = (title: Words) => ({ published: { title, plain: title }, sent: { title, plain: title }, saved: { title, plain: title } });
