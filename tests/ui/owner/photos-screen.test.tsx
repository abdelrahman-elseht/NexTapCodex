// Guards the Photos screen: what moving, changing and removing do to the gallery (extra photos stay with their card),
// how many more photos fit, and which button is the main one. Uploading and the live picture need a browser.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { PhotosScreen } from "@/apps/owner/screens/live-editor/photos/photos-screen";
import { alreadyThere, movedCard, roomFor, withoutPhoto, withPhoto } from "@/apps/owner/screens/live-editor/photos/use-gallery";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { GalleryImage, ProfileImage } from "@/apps/owner/screens/live-editor/profile-model";

const photo = (name: string): ProfileImage => ({ src: `assets/${name}.avif`, alt: name });
const card = (name: string, ...under: string[]): GalleryImage => ({ ...photo(name), ...(under.length ? { extras: under.map(photo) } : {}) });
const names = (gallery: GalleryImage[]) => gallery.map((one) => [one.alt, ...(one.extras ?? []).map((extra) => extra.alt)].join("+"));
const gallery = [card("a", "a1", "a2"), card("b"), card("c", "c1")];

describe("gallery changes on the Photos screen", () => {
  it("changes a card's photo and keeps the photos under it, or changes one of those", () => {
    expect(names(withPhoto(gallery, { card: 0, extra: null }, photo("new")))).toEqual(["new+a1+a2", "b", "c+c1"]);
    expect(names(withPhoto(gallery, { card: 0, extra: 1 }, photo("new")))).toEqual(["a+a1+new", "b", "c+c1"]);
  });

  it("removes a card with what is under it, or only one photo under it", () => {
    expect(names(withoutPhoto(gallery, { card: 0, extra: null }))).toEqual(["b", "c+c1"]);
    expect(names(withoutPhoto(gallery, { card: 0, extra: 0 }))).toEqual(["a+a2", "b", "c+c1"]);
  });

  it("moves a card one place and stays put at either end", () => {
    expect(names(movedCard(gallery, 1, -1))).toEqual(["b", "a+a1+a2", "c+c1"]);
    expect(movedCard(gallery, 0, -1)).toBe(gallery);
    expect(movedCard(gallery, 2, 1)).toBe(gallery);
  });

  it("does not add a photo twice, a card's own photo included", () => {
    expect(alreadyThere(gallery, "assets/a.avif", photo("a"))).toBe(true);
    expect(alreadyThere(gallery, "assets/a.avif", photo("a2"))).toBe(true);
    expect(alreadyThere(gallery, "assets/a.avif", photo("b"))).toBe(false);
    expect(alreadyThere(gallery, null, photo("b"))).toBe(true);
    expect(alreadyThere(gallery, null, photo("a1"))).toBe(false);
  });

  it("counts the room left: 30 photos in all and 14 under one", () => {
    const full = Array.from({ length: 30 }, (_, index) => card(`p${index}`));
    expect(roomFor(full, null)).toBe(0);
    expect(roomFor(full.slice(0, 28), 0)).toBe(2);
    expect(roomFor([card("a", ...Array.from({ length: 14 }, (_, index) => `x${index}`))], 0)).toBe(0);
  });
});

const screen = (locale: "en" | "ar", publishShown: boolean) => renderToStaticMarkup(
  <PhotosScreen ctx={{ locale, businessId: "b", pageId: "p" } as EditorContext} model={{ ...normalizeProfileModel({ language: "en" }, "ltr"), gallery }}
    update={async () => true} onBack={() => undefined} onCover={() => undefined} publishShown={publishShown} troubled={false} bar={() => null} />);
const addButtons = (html: string) => [...html.matchAll(/<button[^>]*data-help="photos\.add"[^>]*>/g)].map((match) => (match[0].includes("bg-primary") ? "main" : "quiet"));

describe("the Photos screen", () => {
  it("makes adding photos the main button only while there is nothing to publish", () => {
    expect(addButtons(screen("en", false))).toEqual(["main"]);
    expect(addButtons(screen("en", true))).toEqual(["quiet"]);
  });

  it("says the count in Arabic", () => {
    expect(screen("ar", false)).toContain("6 من 30 صورة");
  });
});
