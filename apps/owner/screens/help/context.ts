// Reads what Help needs to know about this business and page: the plan (shared read, plan-features.tsx), whether stamps
// are on and whether the page offers delivery. A failed read stays "unknown" (help/visible.ts).
import { ownerGet } from "../../api";
import { lockedTier, readPlanFeatures } from "../../plan-features";
import type { HelpContext } from "../../help/visible";

export async function readHelpContext(businessId: string, pageId: string, store: boolean | null, role: HelpContext["role"],
  access: HelpContext["access"] = null): Promise<HelpContext> {
  const plan = await readPlanFeatures(businessId);
  const ok = <T,>(read: boolean, request: () => Promise<T>) => (read ? request().catch(() => null) : Promise.resolve(null));
  const [loyalty, modes] = await Promise.all([
    ok(store !== false && lockedTier(plan, "loyalty") === null, () => ownerGet<{ program?: { enabled?: boolean } }>(businessId, pageId, "/loyalty/settings")),
    ok(lockedTier(plan, "cart") === null, () => ownerGet<{ orderModes?: string[] }>(businessId, pageId, "/order-modes")),
  ]);
  return { plan, store, role, access, loyaltyOn: loyalty?.program?.enabled ?? null, delivery: modes?.orderModes?.includes("delivery") ?? null };
}
