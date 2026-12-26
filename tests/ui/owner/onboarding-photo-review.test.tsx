// Covers the media step's confirm lists (onboarding/photo-review.tsx): a suggested photo shows its candidate items as tap chips (the AI's first pick filled) plus
// "none of these", and a placed photo shows its item's name with a small "change" link that, once opened, shows the chips instead. Arabic first, English for every string.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { ExtraPhoto, PlacedPhoto, SuggestedPhoto } from "@/apps/owner/screens/onboarding/photo-review";
import type { Locale } from "@/apps/owner/screens/onboarding/types";

const noop = () => undefined;
const file = new File(["x"], "IMG_0001.jpg", { type: "image/jpeg" });
const choices = [{ id: "p2", title: "Two" }, { id: "p1", title: "One" }, { id: "p3", title: "Three" }];

describe.each(["ar", "en"] as Locale[])("the photo confirm lists in %s", (locale) => {
  const t = copyFor(locale);
  it("a suggested photo lists each candidate as a chip, the first one filled, and offers none of these", () => {
    const html = renderToStaticMarkup(<SuggestedPhoto t={t} file={file} choices={choices} busy={false} onPick={noop} onNone={noop} onReplace={noop} />);
    expect(html).toContain(t.media.photoState.pick);
    for (const choice of choices) expect(html).toContain(`data-chip="${choice.id}"`);
    expect(html.indexOf('data-chip="p2"')).toBeLessThan(html.indexOf('data-chip="p1"'));
    expect(html).toContain('data-chip="none"');
    expect(html).toContain(t.media.notThere);
  });

  it("a placed photo shows its item and a change link; opened, it shows the chips and no link", () => {
    const closed = renderToStaticMarkup(<PlacedPhoto t={t} file={file} name="Lotus San Sebastian" open={false} choices={choices} busy={false} onOpen={noop} onClose={noop} onPick={noop} />);
    expect(closed).toContain("Lotus San Sebastian");
    expect(closed).toContain("data-change");
    expect(closed).toContain(t.media.change);
    expect(closed).not.toContain("data-chip");
    const open = renderToStaticMarkup(<PlacedPhoto t={t} file={file} name="Lotus San Sebastian" open choices={choices} busy={false} onOpen={noop} onClose={noop} onPick={noop} />);
    expect(open).not.toContain("data-change");
    for (const choice of choices) expect(open).toContain(`data-chip="${choice.id}"`);
    expect(open).toContain(t.media.cancelChange);
  });

  it("a photo for an item that already has one says 'another photo for <item>' with add and leave it, and the other candidates as chips", () => {
    const html = renderToStaticMarkup(<ExtraPhoto t={t} file={file} name="Lotus San Sebastian" choices={choices} busy={false} onAdd={noop} onSkip={noop} onPick={noop} />);
    expect(html).toContain(t.media.extraPhoto("Lotus San Sebastian"));
    expect(html).toContain("data-extra-add");
    expect(html).toContain(t.media.addExtra);
    expect(html).toContain("data-extra-skip");
    expect(html).toContain(t.media.skipPhoto);
    for (const choice of choices) expect(html).toContain(`data-chip="${choice.id}"`);
  });

  it("has Arabic first-class copy and English for every new string", () => {
    expect(copyFor("ar").media.change).toBe("تغيير");
    expect(copyFor("ar").media.notThere).toBe("غير موجود");
    expect(copyFor("ar").media.extraPhoto("لاتيه")).toBe("صورة إضافية لـ لاتيه");
    expect(copyFor("en").media.addExtra.length).toBeGreaterThan(0);
    for (const key of ["notThere", "change", "cancelChange", "placedTitle", "reviewTitle", "changeFailed"] as const) expect(copyFor("en").media[key].length).toBeGreaterThan(0);
  });
});
