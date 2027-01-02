// Covers the last rows of the new café setup (apps/owner/screens/setup/screens/live-lessons.tsx): the line about a menu for a day or a season
// stands last, only on a plan that may make one, and leads to the Menu times page. Excludes layout, which needs a browser.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { testId?: string; title: string; sub?: string; onPress?: () => void };
const seen = vi.hoisted(() => ({ rows: [] as Row[], went: [] as string[] }));
vi.mock("react-router-dom", async (original) => ({ ...await original<typeof import("react-router-dom")>(), useNavigate: () => (to: string) => { seen.went.push(to); } }));
vi.mock("@/apps/owner/screens/setup/screens/setup-row", () => ({ SetupRow: (props: Row) => { seen.rows.push(props); return null; } }));

import { LiveLessons } from "@/apps/owner/screens/setup/screens/live-lessons";
import { SetupContext } from "@/apps/owner/screens/setup/step";
import { planOf, type SetupState } from "@/apps/owner/screens/setup/use-setup";

const draw = (features: Parameters<typeof planOf>[0], locale: "en" | "ar" = "en") => {
  const state = { businessId: "b", pageId: "p", locale, plan: planOf(features), save: () => Promise.resolve() } as unknown as SetupState;
  renderToStaticMarkup(<SetupContext.Provider value={state}><LiveLessons /></SetupContext.Provider>);
  return seen.rows;
};
beforeEach(() => { seen.rows = []; seen.went = []; });

describe("new setup, the line about a menu for a day or a season", () => {
  it("stands last and opens the Menu times page", async () => {
    const last = draw({}).at(-1)!;
    expect(last).toMatchObject({ testId: "special-menu", title: "A menu for a day or a season", sub: "Optional. Make one in Menu times." });
    last.onPress!();
    await vi.waitFor(() => expect(seen.went).toEqual(["/owner/businesses/b/pages/p/catalog?view=times"]));
    expect(draw({}, "ar").at(-1)!.title).toBe("قائمة ليوم أو موسم");
  });

  it.each([{ menuTimes: false }, { menuTimesEdit: false }, { catalog: false }])("is left out on a plan with %o", (features) => {
    expect(draw(features).map((row) => row.testId)).not.toContain("special-menu");
  });
});
