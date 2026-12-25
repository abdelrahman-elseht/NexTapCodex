// Covers what "Keep my change" saves after another phone saved the page first: this phone's changes on top of that save,
// on all four lists. Excludes asking the question and sending the save.
import { describe, expect, it } from "vitest";
import { mergeDraft } from "@/apps/owner/screens/live-editor/merge-draft";

const service = (title: string, price: string, description: string) => ({ title, price, description, image: { src: "a.avif", alt: "a" }, points: ["one", "two", ""] });
const page = {
  businessName: "Cafe",
  services: [service("Brew", "60.00 EGP", "old"), service("Bar", "90.00 EGP", "old")],
  reviews: [{ quote: "Good", author: "Name original", rating: 5 }],
  faqs: [{ question: "Open?", answer: "Answer original" }],
  branches: [{ name: "West", address: "1 Street" }],
};
const change = (edit: (next: typeof page) => void) => { const next = structuredClone(page); edit(next); return next; };

describe("keeping my change over another phone's save", () => {
  it("keeps the other phone's service description and location name beside my price", () => {
    const theirs = change((next) => { next.services[0]!.description = "new words"; next.branches[0]!.name = "East"; });
    const mine = change((next) => { next.services[0]!.price = "70.00 EGP"; });
    const merged = mergeDraft(page, mine, theirs);
    expect(merged.services[0]).toMatchObject({ price: "70.00 EGP", description: "new words" });
    expect(merged.branches[0]!.name).toBe("East");
    expect(merged.services).toHaveLength(2);
  });

  it("keeps both edits to one review and one question, the renamed field too", () => {
    const theirs = change((next) => { next.reviews[0]!.author = "A name"; next.faqs[0]!.answer = "A answer"; });
    const mine = change((next) => { next.reviews[0]!.quote = "Great"; next.faqs[0]!.question = "Open today?"; });
    const merged = mergeDraft(page, mine, theirs);
    expect(merged.reviews).toEqual([{ quote: "Great", author: "A name", rating: 5 }]);
    expect(merged.faqs).toEqual([{ question: "Open today?", answer: "A answer" }]);
  });

  it("takes mine where both changed the same field", () => {
    const merged = mergeDraft(page, change((next) => { next.businessName = "Mine"; }), change((next) => { next.businessName = "Theirs"; }));
    expect(merged.businessName).toBe("Mine");
  });

  it("keeps what each phone added, removed and moved", () => {
    const theirs = change((next) => { next.faqs.push({ question: "Theirs?", answer: "t" }); next.services.splice(1, 1); });
    const mine = change((next) => { next.faqs.push({ question: "Mine?", answer: "m" }); next.services[0]!.price = "1.00 EGP"; });
    const merged = mergeDraft(page, mine, theirs);
    expect(merged.faqs.map((faq) => faq.question).sort()).toEqual(["Mine?", "Open?", "Theirs?"]);
    expect(merged.services.map((one) => one.title)).toEqual(["Brew"]);

    const moved = mergeDraft(page, change((next) => { next.services.reverse(); }), change((next) => { next.services[0]!.description = "new words"; }));
    expect(moved.services.map((one) => [one.title, one.description])).toEqual([["Bar", "old"], ["Brew", "new words"]]);

    const removed = mergeDraft(page, change((next) => { next.services.splice(0, 1); }), change((next) => { next.services[0]!.description = "new words"; }));
    expect(removed.services.map((one) => one.title)).toEqual(["Bar"]);
  });

  it("never mixes two photos into one", () => {
    const base = { logo: { src: "", alt: "l", mediaAssetId: "1", mediaContentType: "image/avif" } };
    const merged = mergeDraft(base, { logo: { ...base.logo, mediaAssetId: "2" } }, { logo: { ...base.logo, mediaAssetId: "3", mediaContentType: "image/webp" } });
    expect(merged.logo).toMatchObject({ mediaAssetId: "2", mediaContentType: "image/avif" });
  });
});
