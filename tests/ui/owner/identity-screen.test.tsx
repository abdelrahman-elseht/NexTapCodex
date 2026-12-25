// Guards "Name, logo and cover": what the one rating box stores (Arabic keyboards included), which rows the screen
// shows (the open-or-closed words only while no hours are set), and that each row and photo picker is there in both
// languages. Choosing, uploading and the live picture run in a browser (tests/e2e/owner-photo-crop.spec.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IdentityScreen } from "@/apps/owner/screens/live-editor/identity/identity-screen";
import { typedRating } from "@/apps/owner/screens/live-editor/identity/typed-rating";
import { withRows } from "@/apps/owner/screens/live-editor/editors/hours-model";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

const model = () => normalizeProfileModel({ language: "en", businessName: "Kiosk", rating: "4.9" }, "ltr");
const screen = (locale: "en" | "ar", shown: ProfileModel) => renderToStaticMarkup(
  <IdentityScreen ctx={{ locale, businessId: "b", pageId: "p" } as EditorContext} model={shown} onCommit={async () => true}
    onBack={() => undefined} onSecondLanguage={() => undefined} bar={() => null} />);
const rows = (html: string) => [...html.matchAll(/data-help="identity\.(cover|logo|name|location|rating|status|language)"/g)].map((match) => match[1]);

describe("name, logo and cover", () => {
  it.each([["", ""], ["4", "4.0"], ["4.75", null], ["4,8", "4.8"], ["٤٫٧", "4.7"], ["0.5", null], ["6", null], ["five", null]])(
    "reads the rating box %j as %j", (typed, stored) => { expect(typedRating(typed)).toBe(stored); });

  it("shows the open-or-closed row only while no hours are set", () => {
    expect(rows(screen("en", model()))).toEqual(["cover", "logo", "name", "location", "rating", "status", "language"]);
    const hours = Array.from({ length: 7 }, () => ({ open: true, start: "09:00", end: "17:00" }));
    expect(rows(screen("en", withRows(model(), hours, "Africa/Cairo")))).not.toContain("status");
  });

  it("offers both photo pickers and the current values in Arabic", () => {
    const html = screen("ar", model());
    expect(html).toContain("الاسم والشعار والغلاف");
    expect(html).toContain("Kiosk");
    expect(html.match(/التقط أو ارفع صورة/g)).toHaveLength(2);
  });
});
