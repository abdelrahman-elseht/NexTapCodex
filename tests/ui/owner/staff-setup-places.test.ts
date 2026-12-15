// Guards the staff phone setup's choice of business (e2e Dec 15: /owner/staff tied a phone to the first business, Northside, with no question).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaffPhoneConfirm, staffPhonePlaces } from "@/apps/owner/screens/counter/staff-setup";
import type { DiscoveryBusiness } from "@/apps/owner/types";

const business = (businessId: string, name: string, kind: "owner" | "staff", pages: DiscoveryBusiness["pages"]): DiscoveryBusiness => ({ businessId, name, membershipKind: kind, pages });
const page = (pageId: string, inStore = false) => ({ pageId, pageKind: "profile", title: pageId, slug: pageId, operatesInStore: inStore });

describe("staff phone places", () => {
  it("lists every owned business at its in-store page, so the owner picks when there are two", () => {
    const places = staffPhonePlaces([
      business("north", "Northside Coffee", "owner", [page("north-main", true)]),
      business("job5", "Job5 Cafe", "owner", [page("job5-main"), page("job5-branch", true)]),
      business("other", "Friend's cafe", "staff", [page("other-main", true)]),
    ]);
    expect(places).toEqual([
      { businessId: "north", pageId: "north-main", name: "Northside Coffee" },
      { businessId: "job5", pageId: "job5-branch", name: "Job5 Cafe" },
    ]);
  });

  it("uses a business the person only works at when they own none, and skips one with no page", () => {
    expect(staffPhonePlaces([business("other", "Friend's cafe", "staff", [page("other-main")]), business("empty", "Empty", "staff", [])]))
      .toEqual([{ businessId: "other", pageId: "other-main", name: "Friend's cafe" }]);
  });
});

describe("staff phone confirm (job 7: opening the link, or one tap, set the phone up with no question)", () => {
  it("asks before setting up, naming the business, with Back only when there is a choice", () => {
    const place = { businessId: "north", pageId: "north-main", name: "Northside Coffee" };
    const one = renderToStaticMarkup(createElement(StaffPhoneConfirm, { place, ar: false, busy: false, onConfirm: () => undefined }));
    expect(one).toContain("Make this phone a staff phone for Northside Coffee?");
    expect(one).toContain("Make it a staff phone");
    expect(one).not.toContain("Back");
    const ar = renderToStaticMarkup(createElement(StaffPhoneConfirm, { place, ar: true, busy: false, onConfirm: () => undefined, onBack: () => undefined }));
    expect(ar).toContain("هاتف موظفين لـ Northside Coffee");
    expect(ar).toContain("رجوع");
  });

  it("sets up only from the confirm button, never on load or on picking a business", () => {
    const source = readFileSync("apps/owner/screens/counter/staff-setup.tsx", "utf8");
    expect(source.match(/setUp\(/g)).toHaveLength(1);
    expect(source).toContain("onConfirm={() => void setUp(chosen)}");
  });
});
