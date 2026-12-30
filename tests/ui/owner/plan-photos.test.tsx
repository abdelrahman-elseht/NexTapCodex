// Covers "Photos on your page": the button over the photo limit, the grouping by place and the words above the list.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { PhotoList, photoGroups } from "@/apps/owner/plan-photos";
import { PlanDetails, type PlanUsage } from "@/apps/owner/plan-usage";
import type { CountedPhoto } from "@/workers/phase1-foundation/src/domain/counted-photos";

const use = (key: string, title: string | null = null, main = 0) => ({ key, title, main });
const photos: CountedPhoto[] = [
  { id: "p1", contentType: "image/webp", uses: [use("catalog:fries", '{"en":"Fries"}'), use("catalog:latte", '{"en":"Latte","ar":"لاتيه"}', 1)] },
  { id: "g1", contentType: "image/webp", uses: [use("section:profile-view:root.gallery.0")] },
  { id: "x1", contentType: "image/webp", uses: [use("catalog:fries", '{"en":"Fries"}')] },
  { id: "s1", contentType: "image/webp", uses: [use("section:profile-view:root.services.0.image")] },
  { id: "o1", contentType: "image/webp", uses: [use("offer:s1:o1")] },
];

const list = (limit: number, locale: "en" | "ar" = "en", fullest = photos.length) => renderToStaticMarkup(
  <MemoryRouter><PhotoList photos={photos} locale={locale} limit={limit} fullest={fullest} link={(to) => `/p/${to}`} thumb={() => ""} /></MemoryRouter>,
);

describe("photos that count toward the limit", () => {
  it("lists each photo once, under the place it is removed from, naming the other places", () => {
    const groups = photoGroups(photos, "en");
    expect(groups.map((group) => [group.title, group.rows.length])).toEqual([["Gallery", 1], ["Products", 2], ["Offers", 1], ["Services", 1]]);
    expect(groups[1]!.rows[0]).toMatchObject({ id: "p1", name: "Latte", place: "Product photo", to: "catalog?product=latte", also: ["Fries"] });
    expect(groups[1]!.rows[1]).toMatchObject({ id: "x1", name: "Fries", place: "Extra or choice photo" });
  });

  it("says how many to remove, and where Open leads", () => {
    const html = list(4);
    expect(html).toContain("Remove 2 to add a new one");
    expect(html).toContain("You have 5, your plan holds 4.");
    expect(html).toContain('href="/p/pages?view=photos"');
    expect(html).toContain('href="/p/catalog?product=latte"');
    expect(html).not.toContain("Another of your pages");
    expect(list(4, "ar")).toContain("احذف صورتين لتضيف صورة جديدة");
  });

  it("says when another page is the fuller one, and when there is room", () => {
    expect(list(7, "en", 9)).toContain("Another of your pages has 9.");
    expect(list(7)).toContain("You can add 2 more");
  });

  it("has no Open for a photo the plan cannot reach, and says to message NexTap", () => {
    const html = renderToStaticMarkup(<MemoryRouter><PhotoList photos={photos} locale="en" limit={4} fullest={5} closed={["products", "categories", "offers"]}
      link={(to) => `/p/${to}`} thumb={() => ""} /></MemoryRouter>);
    expect(html).not.toContain("/p/catalog");
    expect(html).not.toContain("/p/pages#offers");
    expect(html).toContain('href="/p/pages?view=photos"');
    expect(html).toContain("To remove them, message NexTap.");
    expect(html).toContain("https://wa.me/");
    expect(list(4)).not.toContain("message NexTap");
  });

  it("offers the list only over the limit", () => {
    const plan = (imageUsage: number): PlanUsage => ({ tier: 2, revision: 1, imageUsage, imageLimit: 120, entitlements: { catalog: true, cart: true } });
    const shown = (usage: number) => renderToStaticMarkup(<PlanDetails plan={plan(usage)} businessId="b" locale="en" onPhotos={() => {}} />).includes("See which photos to remove");
    expect(shown(120)).toBe(false);
    expect(shown(124)).toBe(true);
  });
});
