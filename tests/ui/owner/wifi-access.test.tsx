// Every way into the Wi-Fi screen is offered only to the owner: the screen refuses any team member, whatever they hold.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mayUse, type Access } from "@/apps/owner/destinations";
import { screenQuickActions } from "@/apps/owner/quick-actions-menu";
import { PageHome } from "@/apps/owner/screens/live-editor/home/page-home";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { moreScreens } from "@/apps/owner/screens/more";
import { ROLES } from "@/apps/owner/screens/team/model";
import { navGroups } from "@/apps/owner/workspace";

const editor = new Set(["page:read", "page:edit"]);
const reader = new Set(["page:read", "leads:read"]);
const everything = new Set([...ROLES.admin, "leads:read", "leads:export", "leads:delete"]);

const inMore = (access: Access) => moreScreens(true, access).flatMap((group) => group.screens);
const inMenu = (access: Access) => navGroups("b", "p", "en", true, access).flatMap((group) => group.items.map((item) => item.id));
const goes = (screen: string, access: Access) => screenQuickActions(screen, true, access).flatMap((action) => ("go" in action ? [action.go] : []));

describe("Wi-Fi setup for a team member", () => {
  it("is in More, the side menu and quick actions for the owner alone", () => {
    for (const access of [editor, reader, everything]) {
      expect(mayUse("wifi", access)).toBe(false);
      expect(inMore(access)).not.toContain("wifi");
      expect(inMenu(access)).not.toContain("wifi");
      expect(goes("leads", access)).not.toContain("wifi");
    }
    expect(inMore(null)).toContain("wifi");
    expect(inMenu(null)).toContain("wifi");
    expect(goes("leads", null)).toContain("wifi");
    // Sign-ups themselves still go by reading them alone.
    expect(inMore(reader)).toContain("leads");
  });

  it("has its row under Your page only when the screen would open", () => {
    const more = (wifiOpen: boolean) => renderToStaticMarkup(<PageHome businessId="b" locale="en" view="more" model={normalizeProfileModel({ businessName: "Cafe", language: "en" }, "ltr")}
      ctx={{ businessId: "b", pageId: "p", locale: "en", presetId: null }} samples={new Set()} styleWaiting={false} wifiOpen={wifiOpen}
      onView={() => undefined} onOpen={() => undefined} onToggleLocale={() => undefined} />);
    expect(more(true)).toContain('data-help="part.wifi"');
    expect(more(false)).not.toContain('data-help="part.wifi"');
    expect(more(false)).toContain('data-help="part.faq"');
  });
});
