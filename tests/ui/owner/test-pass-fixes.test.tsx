// Covers the owner fixes from the Dec 12 phone test pass: update bar position, Schedules editor closed on open, plain labels, the action menu, media rows, errors and invites.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { UPDATE_BAR_CLASS, UpdateBar } from "@/apps/owner/app-update";
import { roleLabel } from "@/apps/owner/ui";
import { BranchOnlyNote, navGroups, paletteFromNavigation } from "@/apps/owner/workspace";
import { mediaDetails, mediaName } from "@/apps/owner/screens/media";
import { ownerErrorText } from "@/apps/owner/error-text";
import { capabilityLabel, deliveryText } from "@/apps/owner/screens/collaborators";

describe("update bar", () => {
  it("sits at the bottom, above the phone's bottom bar, so it covers neither the bar nor the top menu", () => {
    expect(UPDATE_BAR_CLASS).toContain("bottom-[calc(var(--nx-bar,env(safe-area-inset-bottom))+0.75rem)]");
    expect(UPDATE_BAR_CLASS).not.toMatch(/(^|\s)top-/);
  });

  it("has a Later button, so the bar can be put away when it covers the cart (job 5 and 6 test run)", () => {
    const html = renderToStaticMarkup(<UpdateBar locale="en" onLater={() => undefined} onUpdate={() => undefined} />);
    expect(html).toContain(">Later</button>");
    expect(html).toContain(">Update</button>");
    expect(renderToStaticMarkup(<UpdateBar locale="ar" onLater={() => undefined} onUpdate={() => undefined} />)).toContain(">لاحقًا</button>");
  });
});

describe("main page of a business with branches", () => {
  it("says orders, stamps and order phones are per branch instead of \"couldn't be found\" (job 7)", () => {
    const html = renderToStaticMarkup(<BranchOnlyNote locale="en" />);
    expect(html).toContain("This is set up for each branch");
    expect(html).toContain("Switch to a branch");
    expect(renderToStaticMarkup(<BranchOnlyNote locale="ar" />)).toContain("يُضبط هذا لكل فرع");
  });
});

describe("schedules screen", () => {
  it("keeps the editor closed until the owner picks a schedule", () => {
    const source = readFileSync("apps/owner/screens/schedules.tsx", "utf8");
    expect(source).toContain("useState(false)");
    expect(source).toContain("{editorOpen && <Frame");
    expect(source).not.toContain("The Worker validates");
  });
});

describe("plain owner words", () => {
  it("shows the role as a word, not the raw code", () => {
    expect(roleLabel("owner", "en")).toBe("Owner");
    expect(roleLabel("collaborator", "ar")).toBe("عضو في الفريق");
  });

  it("names media files and their use without raw content types", () => {
    const card = { width: 350, height: 440 };
    expect(mediaName({ ...card, itemTitle: '{"en":"Latte","ar":"لاتيه"}' }, "ar")).toBe("لاتيه");
    expect(mediaName({ ...card, itemTitle: '{"en":"Latte"}' }, "ar")).toBe("Latte");
    expect(mediaName({ ...card, itemTitle: null }, "en")).toBe("Item photo");
    expect(mediaDetails({ byteLength: 12_288, referencesCount: 2 }, "en")).toBe("12 KB · used in 2 places");
    expect(mediaDetails({ byteLength: 10, referencesCount: 0 }, "en")).toBe("1 KB · not used on the page");
    expect(mediaDetails({ byteLength: 10, referencesCount: 0, onLivePage: 1 }, "en")).toBe("1 KB · on your live page until you publish");
  });

  it("turns error codes into sentences and keeps real sentences", () => {
    expect(ownerErrorText("stale_revision", "", "en")).not.toContain("stale");
    expect(ownerErrorText("weird_code", "weird_code", "en")).toBe("Something went wrong. Try again.");
    expect(ownerErrorText("weird_code", "Server failed (500)", "ar")).toBe("حدث خطأ. حاول مرة أخرى.");
    expect(ownerErrorText("x", "That photo is too big.", "en")).toBe("That photo is too big.");
  });

  it("says a full menu is full, with the limit, and words other refusals an owner can meet", () => {
    expect(ownerErrorText("catalog_product_limit", "catalog_product_limit", "en")).toContain("up to 300 products");
    expect(ownerErrorText("catalog_product_limit", "catalog_product_limit", "ar")).toContain("300");
    for (const code of ["item_has_no_price", "cashier_name_taken", "page_not_published", "publication_media_source_missing", "image_dimensions_exceed_policy"]) {
      expect(ownerErrorText(code, code, "en"), code).not.toMatch(/Something went wrong|_/);
      expect(ownerErrorText(code, code, "ar"), code).not.toMatch(/حدث خطأ|_/);
    }
  });

  it("labels page access and invite results without codes", () => {
    expect(capabilityLabel("page:read", "en")).toBe("See this page");
    expect(capabilityLabel("future:thing", "en")).toBe("Other access");
    expect(deliveryText("failed", "en")).not.toContain("failed");
  });
});

describe("action menu", () => {
  it("offers every menu page, grouped like the menu, in the owner's language", () => {
    for (const locale of ["en", "ar"] as const) {
      const groups = navGroups("b1", "p1", locale, true);
      const go = vi.fn();
      const actions = paletteFromNavigation(groups, go);
      expect(actions).toHaveLength(groups.reduce((total, group) => total + group.items.length, 0));
      expect(new Set(actions.map((action) => action.group))).toEqual(new Set(groups.map((group) => group.label)));
      actions.at(-1)?.onSelect();
      expect(go).toHaveBeenCalledWith(groups.at(-1)?.items.at(-1)?.href);
    }
  });
});
