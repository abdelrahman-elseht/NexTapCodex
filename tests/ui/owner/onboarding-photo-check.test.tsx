// Covers the one-tap photo check (apps/owner/screens/onboarding/photo-check.tsx) as rendered markup in Arabic and English: one photo at a time with a
// "1 of 3" line, the 2 or 3 close items as big buttons with the model's pick pre-selected and marked "Suggested", the flavour row for an item with flavours
// (its likeliest flavour pre-selected), one Confirm, quiet "Other item" and "Not on the menu", no scores, and the done line after the last photo; a flavour
// that already has a photo shows both, the current one kept by default (keeping it puts the new photo on nothing, steps/media.tsx).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { keepInView, PhotoCheck, type CheckPhoto } from "@/apps/owner/screens/onboarding/photo-check";

const file = new File(["x"], "IMG_1.jpg", { type: "image/jpeg" });
const names: Record<string, string> = { w: "Waffle", c: "Cheese Cake", s: "San Sebastian", m: "Muffin" };
const photo = (over: Partial<CheckPhoto> = {}): CheckPhoto => ({ id: 1, file, candidates: [{ id: "c", title: "Cheese Cake" }, { id: "s", title: "San Sebastian" }], suggested: "c", ...over });
const render = (locale: "ar" | "en", photos: CheckPhoto[], checked = 0, saving = 0) => renderToStaticMarkup(
  <PhotoCheck t={copyFor(locale)} photos={photos} checked={checked} busy={false} saving={saving} nameOf={(id) => names[id] ?? ""} itemsFor={() => Object.entries(names).map(([id, title]) => ({ id, title }))}
    flavoursOf={(id) => id === "w" ? ["Nutella", "Strawberry"] : []} onConfirm={() => undefined} onSkip={() => undefined} />);

describe("one-tap photo check", () => {
  it.each(["en", "ar"] as const)("shows one photo, its close items with the pick pre-selected and marked, one Confirm and the two quiet ways out (%s)", (locale) => {
    const c = copyFor(locale).media.check;
    const html = render(locale, [photo(), photo({ id: 2 }), photo({ id: 3 })], 4);
    expect(html).toContain(c.of(5, 7));
    expect(html.match(/data-choice=/g)).toHaveLength(2);
    expect(html).toMatch(/aria-checked="true" data-choice="c"/);
    expect(html).toMatch(/aria-checked="false" data-choice="s"/);
    expect(html.split(c.suggested)).toHaveLength(2);
    for (const words of [c.item, c.confirm, c.other, c.notOnMenu]) expect(html).toContain(words);
    expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(/\d+\s*%|0\.\d/);
  });

  it("every control is at least 48 px tall; a confirmed photo saving in the background says so, and the next card does not wait for it (browser checks 2026-12-21, 2026-12-22)", () => {
    const html = render("en", [photo()]);
    expect(html.match(/<button[^>]*>/g)!.every((button) => /\b(h-12|min-h-12)\b/.test(button))).toBe(true);
    expect(html).toContain("aspect-[16/9]");
    expect(html).not.toContain(copyFor("en").media.check.saving);
    for (const locale of ["en", "ar"] as const) {
      const c = copyFor(locale).media.check;
      const one = render(locale, [photo()], 1, 1);
      expect(one).toContain(c.saving);
      expect(one).not.toMatch(/<button[^>]*disabled=""[^>]*>[^<]*<\/button>/);
      expect(render(locale, [photo()], 2, 3)).toContain(c.savingMany(3));
      // after the last card, the done line waits with the saving line
      const done = render(locale, [], 3, 1);
      expect(done).toContain(c.done);
      expect(done).toContain(c.saving);
    }
  });

  it("nothing is pre-selected when the model has no pick, so Confirm waits for a tap", () => {
    const html = render("en", [photo({ suggested: undefined })]);
    expect(html).not.toContain('aria-checked="true"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirm<\/button>/);
  });

  it("an item with flavours shows them, the likeliest pre-selected and marked; another photo of an item asks about that item", () => {
    const html = render("en", [photo({ candidates: [{ id: "w", title: "Waffle" }, { id: "m", title: "Muffin" }], suggested: "w", flavourGuess: 1 })]);
    expect(html).toContain("Which flavour?");
    expect(html).toMatch(/aria-checked="true"[^>]*>Strawberry<span[^>]*>Suggested/);
    expect(render("en", [photo({ extraFor: "s", suggested: "s" })])).toContain("Another photo of San Sebastian?");
  });

  it("a placed photo whose flavour was unsure asks only its flavour, the likeliest pre-selected, with Skip and no item buttons (owner decision 2026-12-22)", () => {
    for (const locale of ["en", "ar"] as const) {
      const c = copyFor(locale).media.check;
      const html = render(locale, [photo({ candidates: [], suggested: undefined, flavourGuess: 0, flavourOnly: { itemId: "w", assetId: "a1" } })]);
      expect(html).toContain(c.flavourOf("Waffle"));
      expect(html).not.toContain("data-choice=");
      expect(html).toMatch(/aria-checked="true"[^>]*>Nutella<span/);
      expect(html).toContain(c.skip);
      expect(html).not.toContain(c.notOnMenu);
      expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>[^<]*<\/button>/);
    }
    // nothing pre-selected (no guess): Confirm waits for a tap
    expect(render("en", [photo({ candidates: [], suggested: undefined, flavourOnly: { itemId: "w", assetId: "a1" } })])).toMatch(/<button[^>]*disabled=""[^>]*>Confirm<\/button>/);
  });

  it("when the chosen flavour already has a photo, shows both and keeps the current one by default (owner decision 2026-12-22)", () => {
    for (const locale of ["en", "ar"] as const) {
      const c = copyFor(locale).media.check;
      const card = photo({ candidates: [], suggested: undefined, flavourGuess: 0, flavourOnly: { itemId: "w", assetId: "a1" } });
      const html = renderToStaticMarkup(<PhotoCheck t={copyFor(locale)} photos={[card]} checked={0} busy={false} nameOf={(id) => names[id] ?? ""} itemsFor={() => []}
        flavoursOf={() => ["Nutella", "Strawberry"]} flavourPhotoOf={(itemId, flavour) => itemId === "w" && flavour === 0 ? "/owner/x/preview/media/old.avif" : undefined} onConfirm={() => undefined} onSkip={() => undefined} />);
      expect(html).toContain(c.keepWhich);
      expect(html).toContain('src="/owner/x/preview/media/old.avif"');
      expect(html).toMatch(new RegExp(`aria-checked="true"[^>]*>.*?${c.current}`));
      expect(html).toMatch(new RegExp(`aria-checked="false"[^>]*>.*?${c.newPhoto}`));
      expect(html.match(/<button[^>]*>/g)!.every((button) => /\b(h-12|min-h-12)\b/.test(button))).toBe(true);
      // the two tiles take the big photo's place, so Confirm and Skip fit above the footer (browser check 2026-12-22)
      expect(html).not.toContain("aspect-[16/9]");
    }
    // a flavour with no photo of its own: no choice to make
    expect(render("en", [photo({ candidates: [], suggested: undefined, flavourGuess: 1, flavourOnly: { itemId: "w", assetId: "a1" } })])).not.toContain(copyFor("en").media.check.keepWhich);
  });

  it("says all photos are checked after the last one, and shows nothing before any", () => {
    expect(render("ar", [], 3)).toContain(copyFor("ar").media.check.done);
    expect(render("en", [], 0)).toBe("");
  });

  it("puts a new card on screen from its top, with Confirm above the footer, wherever the page was scrolled (browser check 2026-12-22: cards 2, 5 and 9 above the screen)", () => {
    const g = globalThis as Record<string, unknown>;
    const saved = { window: g.window, document: g.document, ResizeObserver: g.ResizeObserver };
    const scrolled: number[] = [];
    let shift = 0;
    const box = (top: number, height: number) => ({ getBoundingClientRect: () => ({ top: top - shift, bottom: top - shift + height }) });
    g.window = { innerHeight: 844, scrollBy: ({ top }: { top: number }) => { scrolled.push(Math.round(top)); shift += top; } };
    g.document = { querySelector: (selector: string) => selector === "footer[data-footer-bar]" ? { getBoundingClientRect: () => ({ top: 711 }) } : null };
    delete g.ResizeObserver;
    try {
      const at = (cardTop: number, confirmBottom: number) => { scrolled.length = 0; shift = 0; const card = { ...box(cardTop, 500), isConnected: true, scrollIntoView: () => undefined }; keepInView(card as unknown as HTMLElement, box(confirmBottom - 48, 48) as unknown as HTMLElement); return scrolled; };
      expect(at(-400, -100)).toEqual([-408]);          // above the screen: brought down to its top
      expect(at(900, 1300)).toEqual([892]);             // below the screen
      expect(at(8, 760)).toEqual([57]);                 // its top on screen, Confirm under the footer: Confirm comes up
      expect(at(9, 600)).toEqual([]);                   // already in place
    } finally { Object.assign(g, saved); }
  });
});
