// A team member is offered only the lessons and documents their grants can carry to the end (apps/owner/help/access.ts).
import { describe, expect, it } from "vitest";
import { LESSON_GRANTS, mayFollow, mayRead } from "@/apps/owner/help/access";
import { initialState, reduce, type State } from "@/apps/owner/help/tour/engine";
import { search } from "@/apps/owner/help/search";
import { topics } from "@/apps/owner/help/topics";
import { helpDocs } from "@/apps/owner/help/topics/docs";
import { certain, visibleDocs, type HelpContext } from "@/apps/owner/help/visible";
import { ringCopy } from "@/apps/owner/counter-ring/copy";
import { ROLES } from "@/apps/owner/screens/team/model";

/** Everything known and on, so only the person's grants take topics away. */
const context = (access: HelpContext["access"]): HelpContext =>
  ({ plan: null, store: true, role: access ? "staff" : "owner", loyaltyOn: true, delivery: true, ...(access === undefined ? {} : { access }) });
const member = (...grants: string[]) => new Set(["page:read", ...grants]);
const shown = (access: Set<string>) => visibleDocs(helpDocs, context(access));
const ids = (access: Set<string>) => shown(access).map((doc) => doc.id);
const lessons = (access: Set<string>) => Object.values(topics).filter((topic) => !topic.counter && mayFollow(topic, access)).map((topic) => topic.id);

describe("Help for a team member", () => {
  it("leaves the owner every topic", () => {
    expect(visibleDocs(helpDocs, context(null))).toHaveLength(helpDocs.length);
    expect(Object.values(topics).every((topic) => mayFollow(topic, null))).toBe(true);
  });

  it("offers someone who can only look no lesson of a screen their menus leave out", () => {
    const look = member();
    // the tours of the new café setup run only inside it
    expect(lessons(look).filter((id) => !id.startsWith("tour-setup-")).sort()).toEqual(["share", "share-link", "tour-help", "tour-overview", "tour-share", "tour-usage", "tour-more", "tour-account"]
      .filter((id) => topics[id]).sort());
    for (const id of ["wifi", "wifi-details", "change-price", "sold-out", "edit", "planned-changes", "pager"]) expect(ids(look)).not.toContain(id);
    expect([...new Set(shown(look).map((doc) => doc.screen))].sort()).toEqual(["overview", "share"]);
    for (const query of ["wifi", "واي فاي"]) expect(search(shown(look), query, helpDocs)).toEqual([]);
    // Home's "I want to..." and its screen pictures come from what is certain.
    expect(shown(look).filter((doc) => certain(doc.need, context(look))).map((doc) => doc.id)).toContain("share-link");
  });

  it("leaves Wi-Fi setup to the owner, whose screen alone opens, and sign-ups to whoever may read them", () => {
    for (const access of [member("page:edit"), member("page:edit", "leads:read"), new Set(ROLES.admin)]) {
      expect(ids(access)).not.toContain("wifi");
      expect(ids(access)).not.toContain("wifi-details");
    }
    expect(ids(member("leads:read"))).not.toContain("signups");
    expect(ids(member("leads:read", "leads:export"))).toContain("signups");
    expect(ids(member("leads:read", "leads:export"))).not.toContain("signup-delete");
  });

  it("keeps jobs that end at a refused press from someone without that switch", () => {
    const menu = new Set(ROLES.menu);
    expect(ids(menu)).toEqual(expect.arrayContaining(["change-price", "product-photo", "add-category", "product-offer"]));
    for (const id of ["sold-out", "publish-products", "make-offer", "pager", "stamp", "cashiers"]) expect(ids(menu)).not.toContain(id);
    expect(ids(member("catalog:products_edit", "page:publish"))).toContain("sold-out");
    expect(ids(member("catalog:products_edit"))).not.toContain("product-photo");
    expect(ids(member("catalog:products_edit"))).not.toContain("product-offer");
    expect(ids(member("page:edit"))).not.toContain("page-logo");
    expect(ids(member("page:edit"))).not.toContain("loyalty-setup");
    expect(ids(member("page:edit", "loyalty:manage"))).toContain("loyalty-setup");
    expect(ids(member("tracking:manage"))).toContain("stats");
    expect(ids(member("page:edit"))).not.toContain("stats");
  });

  it("gives an admin everything but what is the owner's alone", () => {
    const hidden = helpDocs.filter((doc) => !mayRead(doc, new Set(ROLES.admin)));
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden.every((doc) => doc.need?.owner || doc.screen === "collaborators" || doc.screen === "wifi")).toBe(true);
    const everyGrant = new Set(ROLES.admin);
    for (const doc of helpDocs.filter((one) => one.need?.owner && one.lesson)) expect(mayFollow(topics[doc.lesson!]!, everyGrant), doc.id).toBe(false);
  });

  it("names only lessons there are", () => {
    for (const id of Object.keys(LESSON_GRANTS)) expect(topics[id], id).toBeDefined();
  });
});

/** Products shows such a person no "Publish changes", only who has to publish (screens/catalog/publish-bar.tsx). */
describe("a Products lesson's Publish step", () => {
  const menu = new Set(ROLES.menu);
  const ending = Object.values(topics).filter((topic) => mayFollow(topic, menu) && topic.steps.some((step) => step.anchor === "catalog.publish" && !topic.tour));
  const at = (id: string, present: string[]) => {
    const step = topics[id]!.steps.findIndex((one) => one.anchor === "catalog.publish");
    const start: State = { ...initialState, status: "running", topicId: id, step };
    return { step, state: reduce(start, { type: "world", world: { screen: "catalog", present, states: {}, item: null } }, topics) };
  };

  it("ends for someone who may not publish on the sentence that says who has to", () => {
    expect(ending.map((topic) => topic.id)).toEqual(expect.arrayContaining(["change-price", "add-category"]));
    for (const topic of ending) expect(at(topic.id, ["catalog.ask-publisher"]).state, topic.id).toMatchObject({ status: "done", outcome: "other" });
  });

  it("still waits on the button for someone who may", () => {
    for (const topic of ending) {
      const { step, state } = at(topic.id, ["catalog.publish"]);
      expect(state, topic.id).toMatchObject({ status: "running", step });
    }
  });
});

describe("Counter mode's words", () => {
  it("say it is about the phone in hand", () => {
    expect(ringCopy.en.off).toBe("Counter mode is off on this phone.");
    expect(ringCopy.ar.off).toContain("هذا الهاتف");
  });
});
