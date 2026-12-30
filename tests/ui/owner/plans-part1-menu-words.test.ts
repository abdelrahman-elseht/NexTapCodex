// The page editor's words for a menu limit of the plan (NexTap plans, part 1): the save is refused with 409, which must
// reach the editors as those words and not as "changed in another tab".
import { describe, expect, it, vi } from "vitest";
import type * as OwnerApi from "@/apps/owner/api";

const ownerPut = vi.hoisted(() => vi.fn());
vi.mock("@/apps/owner/api", async (original) => ({ ...await original<typeof OwnerApi>(), ownerPut }));

import { OwnerConflictError } from "@/apps/owner/api";
import { saveCatalog } from "@/apps/owner/screens/live-editor/editors/catalog-api";

const draft = { categories: [], products: [] };
const refused = (code: string, locale: "en" | "ar") => {
  ownerPut.mockRejectedValueOnce(new OwnerConflictError(code));
  return saveCatalog({ businessId: "b", pageId: "p", locale }, { ...draft, revision: 1 }, draft).then(() => null, (error: unknown) => error as Error);
};

describe("menu limit words in the page editor", () => {
  it.each([["plan_item_limit", "60 items", "لـ60"], ["plan_choice_limit", "3 groups", "بـ3"], ["plan_answer_limit", "20 choices", "بـ20"]])(
    "%s", async (code, english, arabic) => {
      const en = await refused(code, "en");
      expect(en).not.toBeInstanceOf(OwnerConflictError);
      expect(en?.message).toContain(english);
      expect((await refused(code, "ar"))?.message).toContain(arabic);
    });

  it("keeps a change made elsewhere as a conflict", async () => {
    expect(await refused("revision_conflict", "en")).toBeInstanceOf(OwnerConflictError);
  });
});
