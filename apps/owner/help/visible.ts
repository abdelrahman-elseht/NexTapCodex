// Which topics this person sees: the plan's features (plan-features.tsx, no second copy of the tier rules), whether the
// page takes orders in the store, the person's role and grants (access.ts) and two settings. Pure.
// A fact that could not be read is "unknown": its topics stay reachable (search, all jobs, old links), so a needed one is
// never lost, but Help home does not put them forward, so nothing the plan may lock is promised.
import { mayUse, type Access } from "../destinations";
import { lockedTier, type PlanFeatureState } from "../plan-features";
import { mayRead } from "./access";
import type { HelpDoc, Line, Need } from "./types";

export interface HelpContext {
  /** null: the plan read failed. */
  plan: PlanFeatureState | null;
  store: boolean | null;
  role: "owner" | "staff" | null;
  /** A team member's grants on this page (destinations.ts). Null or absent: everything. */
  access?: Access;
  loyaltyOn: boolean | null;
  delivery: boolean | null;
}

/** False only when something needed is known to be missing. */
export function allows(need: Need | undefined, context: HelpContext): boolean {
  if (!need) return true;
  if (need.feature && lockedTier(context.plan, need.feature) !== null) return false;
  // Orders, stamps and order phones: the page takes orders, and the person may open those screens.
  if (need.store && (context.store === false || !mayUse("pager-devices", context.access ?? null))) return false;
  if (need.owner && context.role === "staff") return false;
  if (need.setting === "loyalty" && context.loyaltyOn === false) return false;
  if (need.setting === "delivery" && context.delivery === false) return false;
  return true;
}

/** True when everything a lock depends on was read and is there. */
export function certain(need: Need | undefined, context: HelpContext): boolean {
  if (!allows(need, context)) return false;
  return !(need?.feature && !context.plan) && !(need?.store && context.store === null) && !(need?.owner && !context.role);
}

/** The topics this person sees, with the steps and lines they cannot use taken out. */
export function visibleDocs(docs: readonly HelpDoc[], context: HelpContext): HelpDoc[] {
  const lines = (list: readonly Line[] | undefined) => list?.filter((line) => allows(line.need, context));
  return docs.filter((doc) => allows(doc.need, context) && mayRead(doc, context.access ?? null)).map((doc) => ({
    ...doc,
    steps: doc.steps.filter((step) => allows(step.need, context)).map((step) => ({
      ...step,
      ...(step.careful ? { careful: lines(step.careful)! } : {}),
      ...(step.tips ? { tips: lines(step.tips)! } : {}),
    })),
    ...(doc.answer ? { answer: lines(doc.answer)! } : {}),
  }));
}
