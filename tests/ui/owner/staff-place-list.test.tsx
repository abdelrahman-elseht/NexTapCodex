// Guards the staff phone list's search and type buttons (G-4, TEAM_SIGNIN_SCREEN.md).
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { foldName, placeType, shownPlaces, StaffPlaceList } from "@/apps/owner/screens/counter/staff-place-list";
import type { StaffPhonePlace } from "@/apps/owner/screens/counter/staff-setup";

const place = (name: string, businessType?: string): StaffPhonePlace => ({ businessId: name, pageId: name, name, ...(businessType ? { businessType } : {}) });
const many = [place("Beit El Kahwa", "restaurant"), place("Cotton Lane", "clothing"), place("El Shifa Pharmacy", "pharmacy"), place("Glow Salon", "salon"),
  place("Koshary Corner", "restaurant"), place("صيدلية الأمل 24", "pharmacy"), place("Nile View Café", "restaurant"), place("Old Page")];
const list = (places: StaffPhonePlace[], filter = { query: "", type: "all" as const }, locale: "en" | "ar" = "en") =>
  renderToStaticMarkup(<StaffPlaceList places={places} locale={locale} filter={filter} onFilter={() => undefined} onPick={() => undefined} />);

describe("staff phone list", () => {
  it("matches names whatever the case, accents, alef form or digits", () => {
    expect(foldName("صيدلية الأمل ٢٤")).toBe(foldName("صيدلية الامل 24"));
    expect(shownPlaces(many, "cafe", "all").map((one) => one.name)).toEqual(["Nile View Café"]);
    expect(shownPlaces(many, "الامل ٢٤", "all").map((one) => one.name)).toEqual(["صيدلية الأمل 24"]);
  });

  it("searches every name while typing, and groups by type otherwise", () => {
    expect(shownPlaces(many, "", "pharmacy").map((one) => one.name)).toEqual(["El Shifa Pharmacy", "صيدلية الأمل 24"]);
    expect(shownPlaces(many, "glow", "pharmacy").map((one) => one.name)).toEqual(["Glow Salon"]);
    expect([placeType("supermarket"), placeType("general"), placeType(undefined)]).toEqual(["market", "other", "other"]);
  });

  it("offers search above seven names, with a button and a count for each type there is", () => {
    const html = list(many);
    expect(html).toContain("Search by name");
    for (const text of ["All", "Cafés and food", "Pharmacies", "Salons", "Clothing", "Other"]) expect(html).toContain(text);
    expect(html).not.toContain("Markets");
    expect(list(many, undefined, "ar")).toContain("مطاعم وكافيهات");
  });

  it("shows neither for a few names of one type, and says when nothing matches", () => {
    const two = list(many.slice(0, 1).concat(many[4]!));
    expect(two).not.toContain("Search by name");
    expect(two).not.toContain("Cafés and food");
    const none = list(many, { query: "zzz", type: "all" });
    expect(none).toContain("No business with that name.");
    expect(none).toContain("Show all");
  });
});
