import { describe, expect, it } from "vitest";
import type { MenuReading } from "@/apps/owner/screens/onboarding/api";
import { joinMenu, mergeMenu, planMenuRead } from "@/apps/owner/screens/onboarding/menu-parts";
import { pressedSocialKeyOf, type PhotoItem } from "@/apps/owner/screens/onboarding/use-photo-intake";
import { bySize, isPdf, isPhotoFile, MAX_PHOTO_BYTES, megabytes } from "@/apps/owner/screens/setup/reading-files";
import { nothingSaved, readSaved, writeSaved } from "@/apps/owner/screens/setup/reading-store";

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
    expect(megabytes(MAX_PHOTO_BYTES + 1)).toBe(20.1);
    expect(megabytes(21.05 * 1024 * 1024)).toBe(21.1);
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

  it("reads only the added menu page, and again only the pages read beside one taken away", () => {
    const parts = [{ ids: ["a", "b"], reading: { ...menu("Flat white", "1"), images: [{ imageId: "1", status: "ok", rows: 1 }, { imageId: "2", status: "not_clear", rows: 0 }] } as MenuReading }];
    expect(planMenuRead(parts, ["a", "b", "c"]).send).toEqual(["c"]);
    // the unclear page taken away costs nothing; a page with items takes its whole reading with it
    expect(planMenuRead(parts, ["a", "c"])).toMatchObject({ send: ["c"], kept: parts });
    expect(planMenuRead(parts, ["b", "c"])).toEqual({ send: ["b", "c"], kept: [] });
    expect(joinMenu(parts, ["a"])!.images.map((image) => image.imageId)).toEqual(["1"]);
    expect(joinMenu([], [])).toBeNull();
  });

  it("keeps a row printed on two pages once, in the rows and in the importer's text", () => {
    const later = menu("Flat white", "b");
    const both = mergeMenu(menu("Flat white", "a"), { ...later, rows: [...later.rows, ...menu("Latte", "b").rows], csv: `${later.csv}\nCoffee,"Latte\nlarge",95\n` });
    expect(both.rows.map((row) => row.values["name EN"])).toEqual(["Flat white", "Latte"]);
    expect(both.csv).toBe('section,name EN,price\nCoffee,Flat white,95\nCoffee,"Latte\nlarge",95');
  });

  it("takes a picture by its first bytes, not by its name", async () => {
    const of = (bytes: number[] | string) => new Blob([typeof bytes === "string" ? bytes : new Uint8Array(bytes)]);
    expect(await Promise.all([of([0xff, 0xd8, 0xff]), of([0x89, 0x50, 0x4e, 0x47]), of("RIFF0000WEBP"), of("0000ftypavif")].map(isPhotoFile))).toEqual([true, true, true, true]);
    expect(await isPhotoFile(of("Flat white 95"))).toBe(false);
  });
});
