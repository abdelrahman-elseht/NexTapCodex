// Covers what Home tells a helper who may not publish about a page that is not live yet: who has to publish it, with no
// button to publish. The same sentence is on Your page and on Products.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { HomeStatus } from "@/apps/owner/screens/home/status";
import type { HomeSummary } from "@/apps/owner/screens/home/texts";

const home = (canPublish: boolean, locale: "en" | "ar") => renderToStaticMarkup(<MemoryRouter>
  <HomeStatus businessId="b1" pageId="p1" locale={locale} mayEdit failed={false} onRetry={() => {}} summary={{ live: false, takenDown: false, canPublish } as HomeSummary} />
</MemoryRouter>);

describe("Home, a page that is not live", () => {
  it.each([
    ["en", "Someone who can publish has to publish it.", "Publish your page"],
    ["ar", "يلزم أن ينشرها من له صلاحية النشر.", "انشر صفحتك"],
  ] as const)("asks only someone who may publish to do it (%s)", (locale, who, button) => {
    expect(home(false, locale)).toContain(who);
    expect(home(false, locale)).not.toContain(button);
    expect(home(true, locale)).not.toContain(who);
    expect(home(true, locale)).toContain(button);
  });
});
