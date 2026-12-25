// Who may give "Today's news" an end (screens/live-editor/news/news-screen.tsx): the owner, or someone with Planned changes
// and Publish changes. For anyone else the two timed cards are greyed and the reason is said. Excludes saving and the clock
// sums (tests/unit/owner-today-news.test.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NewsScreen } from "@/apps/owner/screens/live-editor/news/news-screen";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";

const model = normalizeProfileModel({ language: "en", businessName: "Kiosk", update: { message: "Fresh bread" } }, "ltr");
const nothing = () => undefined;
const render = (access: ReadonlySet<string> | null, locale: "en" | "ar" = "en") => renderToStaticMarkup(
  <NewsScreen ctx={{ businessId: "b", pageId: "p", locale, presetId: null }} model={model} access={access} onBack={nothing} onOpenHours={nothing}
    saving={{ onCommit: async () => true, status: "idle", onSaved: nothing }}
    publish={{ run: nothing, state: "idle", publishing: false, slow: false, unpublished: true, neverPublished: false, issue: null, onOpen: nothing }} />);

describe("Today's news for a team member", () => {
  const greyed = (html: string) => [...html.matchAll(/<button[^>]*role="radio"[^>]*>/g)].map((match) => / disabled=""/.test(match[0]));

  it("greys the two timed cards without both switches, and says who can", () => {
    for (const access of [new Set(["page:edit", "page:publish"]), new Set(["page:edit", "schedule:manage"])]) {
      const html = render(access);
      expect(greyed(html)).toEqual([false, true, true]);
      expect(html).toContain("An end needs the owner");
    }
    expect(render(new Set(["page:edit"]), "ar")).toContain("تحديد نهاية للخبر يحتاج المالك");
  });

  it("offers Publish only to someone who may publish", () => {
    expect(render(new Set(["page:edit"]))).not.toContain(">Publish</button>");
    expect(render(new Set(["page:edit"]))).toContain("Someone who can publish has to publish it.");
    expect(render(null)).toContain(">Publish</button>");
    expect(render(null)).not.toContain("An end needs the owner");
  });
});
