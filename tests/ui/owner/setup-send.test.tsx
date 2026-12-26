import { describe, expect, it } from "vitest";
import type { MenuReading } from "@/apps/owner/screens/onboarding/api";
import { pressedSocialKeyOf, type PhotoItem } from "@/apps/owner/screens/onboarding/use-photo-intake";
import { bySize, isPdf, MAX_PHOTO_BYTES, megabytes } from "@/apps/owner/screens/setup/reading-files";
import { mergeMenu, nothingSaved, readSaved, writeSaved } from "@/apps/owner/screens/setup/reading-store";

const store = () => {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, kept };
};
const menu = (name: string, imageId: string): MenuReading => ({
  rows: [{ values: { section: "Coffee", "name EN": name, price: "95" } }], addOns: [], csv: `section,name EN,price\nCoffee,${name},95`,
  images: [{ imageId, status: "ok", rows: 1 }], reviewed: true,
} as unknown as MenuReading);
const file = (name: string, size: number, type: string) => ({ name, size, type }) as File;

describe("new setup: sending photos", () => {
  it("keeps a café's reading for the next visit, under a name sign-out clears, apart from other cafés", () => {
    const local = store();
    writeSaved(local, "cafe-1", "page-1", { ...nothingSaved(), hoursHint: "8 AM - 1 AM" });
    expect(readSaved(local, "cafe-1", "page-1").hoursHint).toBe("8 AM - 1 AM");
    expect(readSaved(local, "cafe-2", "page-1")).toEqual(nothingSaved());
    expect([...local.kept.keys()]).toEqual(["nextap.setup.reading.cafe-1.page-1"]);
  });

  it("starts empty when what is kept cannot be read", () => {
    expect(readSaved({ getItem: () => "{half", setItem: () => undefined }, "cafe-1", "page-1")).toEqual(nothingSaved());
    expect(readSaved(null, "cafe-1", "page-1")).toEqual(nothingSaved());
  });

  it("adds pages read later to the menu already read, with one heading line", () => {
    const both = mergeMenu(menu("Flat white", "a"), menu("Latte", "b"));
    expect(both.rows).toHaveLength(2);
    expect(both.images.map((image) => image.imageId)).toEqual(["a", "b"]);
    expect(both.csv).toBe("section,name EN,price\nCoffee,Flat white,95\nCoffee,Latte,95");
  });

  it("refuses a photo over 20 MB and knows a PDF by type or name", () => {
    const { fits, tooBig } = bySize([file("a.jpg", MAX_PHOTO_BYTES, "image/jpeg"), file("b.jpg", MAX_PHOTO_BYTES + 1, "image/jpeg")]);
    expect(fits.map((item) => item.name)).toEqual(["a.jpg"]);
    expect(tooBig.map((item) => item.name)).toEqual(["b.jpg"]);
    expect(megabytes(MAX_PHOTO_BYTES + 1)).toBe(21);
    expect([isPdf(file("Menu.PDF", 1, "")), isPdf(file("menu", 1, "application/pdf")), isPdf(file("menu.jpg", 1, "image/jpeg"))]).toEqual([true, true, false]);
  });

  it("does not send the same screenshots again when only the logo changed, so a press costs nothing new", () => {
    const item = (id: string, state = "ready") => ({ id, state }) as PhotoItem;
    const shots = [item("a"), item("b")];
    expect(pressedSocialKeyOf(shots, item("logo-picked-by-the-reader"))).toBe(pressedSocialKeyOf(shots, null));
    expect(pressedSocialKeyOf([...shots, item("c")], null)).not.toBe(pressedSocialKeyOf(shots, null));
    // with no screenshots the logo alone is still read once, when it has uploaded
    expect(pressedSocialKeyOf([], item("l", "reading"))).toBe("");
    expect(pressedSocialKeyOf([], item("l"))).not.toBe("");
  });
});
