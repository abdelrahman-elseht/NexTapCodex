// The Team page's rules (apps/owner/screens/team/model.ts): roles fill in the switches, saving sends only what shows.
import { describe, expect, it } from "vitest";
import { draftOf, flip, invitationPlace, pickRole, ROLES, standing, toSave } from "@/apps/owner/screens/team/model";
import { takesOrdersAway } from "@/apps/owner/screens/team/remove-phones";
import { standingText } from "@/apps/owner/screens/team/words";
import { ownerDelegableCapabilities } from "@/workers/phase1-foundation/src/domain/owner-grants";

describe("team roles and switches", () => {
  it("fills in only permissions the Worker already has, and Admin is all of them", () => {
    expect([...ROLES.admin].sort()).toEqual(Object.keys(ownerDelegableCapabilities).sort());
    expect(toSave(pickRole("menu")).sort()).toEqual([...ROLES.menu].sort());
    expect(toSave(pickRole("look"))).toEqual(["page:read"]);
  });

  it("reads a role back from the switches, with what was turned off", () => {
    const admin = pickRole("admin");
    expect(standingText(standing(toSave(flip(admin, "page:publish", false))), [], "en")).toBe("Admin, 1 turned off");
    expect(standing(toSave(flip(admin, "page:edit", false)))).toEqual({ kind: "admin", off: 2 });
    expect(standing(["page:read", "tracking:manage"])).toEqual({ kind: "custom" });
    expect(standing([])).toEqual({ kind: "none" });
  });

  it("moves loyalty stamps with orders, and gives nothing the owner does not see on", () => {
    const stamps = flip(draftOf([]), "loyalty:manage", true);
    expect(toSave(stamps).sort()).toEqual(["loyalty:manage", "page:edit", "page:read"]);
    expect(toSave(flip(stamps, "page:edit", false))).toEqual([]);
    expect(toSave(flip(flip(draftOf([]), "media:upload", true), "media:upload", false))).toEqual([]);
  });

  it("keeps what a helper has today exactly the same until a switch is moved", () => {
    for (const grants of [["page:read"], ["page:read", "page:edit", "leads:export"], ["page:read", "catalog:offers_edit"]]) {
      expect(toSave(draftOf(grants)).sort()).toEqual([...grants].sort());
    }
  });

  it("asks about their phone only when orders are taken away", () => {
    expect(takesOrdersAway(["page:read", "page:edit"], [])).toBe(true);
    expect(takesOrdersAway(["page:read", "page:edit"], ["page:read", "page:edit", "media:upload"])).toBe(false);
    expect(takesOrdersAway(["page:read"], [])).toBe(false);
  });

  it("lists an ended invitation apart from one still waiting", () => {
    const one = { invitationId: "a", invitedEmailKey: "mona@example.com", expiresAt: "2026-12-17T08:00:00.000Z", revokedAt: null, redeemedAt: null };
    expect(invitationPlace(one, Date.parse("2026-12-16T00:00:00.000Z"))).toBe("waiting");
    expect(invitationPlace(one, Date.parse("2026-12-18T00:00:00.000Z"))).toBe("late");
    expect(invitationPlace({ ...one, redeemedAt: "2026-12-11T00:00:00.000Z" }, 0)).toBe("old");
  });
});
