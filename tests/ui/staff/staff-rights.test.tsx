// Covers the grey buttons of a role that may not act: the line under the button and the rule that unknown rights block
// nothing. Excludes the Worker's own checks and GET /admin/me (tests/integration/phase2-contracts/staff).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mayDo, NoRight, StaffRightsProvider } from "@/apps/staff/features/staff-rights";
import type { StaffMe } from "@/apps/staff/features/staff-api";

const editor: StaffMe = { role: "editor", capabilities: ["read", "edit", "media"], addressRequests: false };
const line = (me: StaffMe | null, locale: "en" | "ar" = "en") => renderToStaticMarkup(<StaffRightsProvider me={me}><NoRight right="publish" does={["publish", "بالنشر"]} locale={locale} /></StaffRightsProvider>);

describe("staff rights", () => {
  it("names the role and who to ask, in both languages", () => {
    expect(line(editor)).toContain("Your role (Editor) can&#x27;t publish. Ask a publisher or an administrator.");
    expect(line(editor, "ar")).toContain("دورك (محرر) لا يسمح بالنشر. اطلب من ناشر أو مسؤول.");
  });

  it("says nothing to a role that may, or while the role is unknown", () => {
    expect(line({ ...editor, role: "publisher", capabilities: ["read", "publish"] })).toBe("");
    expect(line(null)).toBe("");
    expect(mayDo(null, "publish")).toBe(true);
  });

  it("answers address requests by the personal grant, not the role", () => {
    expect(mayDo({ ...editor, addressRequests: true }, "address-requests")).toBe(true);
    expect(mayDo({ role: "administrator", capabilities: ["read", "publish"], addressRequests: false }, "address-requests")).toBe(false);
  });
});
