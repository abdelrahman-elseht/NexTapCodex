// Owns the list on /owner/staff that asks which business a staff phone is for (G-4,
// docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md): a search box above more than seven names, and a button for each type of
// business when there are at least two. The setup itself is staff-setup.tsx.
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainDigits } from "../../number-text";
import type { StaffPhonePlace } from "./staff-setup";

export const SEARCH_ABOVE = 7;

// The order the buttons stand in; `presets` are the business types of a page (domain/profile-presentation.ts).
export const PLACE_TYPES = [
  { id: "food", presets: ["restaurant"], en: "Cafés and food", ar: "مطاعم وكافيهات" },
  { id: "market", presets: ["supermarket"], en: "Markets", ar: "سوبر ماركت" },
  { id: "pharmacy", presets: ["pharmacy"], en: "Pharmacies", ar: "صيدليات" },
  { id: "salon", presets: ["salon"], en: "Salons", ar: "صالونات" },
  { id: "clothing", presets: ["clothing"], en: "Clothing", ar: "ملابس" },
  { id: "clinic", presets: ["clinic"], en: "Clinics", ar: "عيادات" },
  { id: "office", presets: ["office"], en: "Offices", ar: "مكاتب" },
  { id: "other", presets: [] as string[], en: "Other", ar: "أخرى" },
] as const;
export type PlaceType = typeof PLACE_TYPES[number]["id"];

export const placeType = (preset: string | null | undefined): PlaceType =>
  PLACE_TYPES.find((type) => (type.presets as readonly string[]).includes(preset ?? ""))?.id ?? "other";

/** A name or a typed search as they are compared: no case, marks or tatweel, one alef, and 0-9 for Arabic digits. */
export const foldName = (value: string) => plainDigits(value).normalize("NFD").replace(/[\p{M}\u0640]/gu, "").replace(/ٱ/g, "ا").toLowerCase().replace(/\s+/g, " ").trim();

export function shownPlaces(places: readonly StaffPhonePlace[], query: string, type: PlaceType | "all"): StaffPhonePlace[] {
  const typed = foldName(query);
  // Typing searches every name, whichever button is chosen.
  if (typed) return places.filter((place) => foldName(place.name).includes(typed));
  return places.filter((place) => type === "all" || placeType(place.businessType) === type);
}

export type PlaceFilter = { query: string; type: PlaceType | "all" };

export function StaffPlaceList({ places, locale, filter, onFilter, disabled, onPick }: {
  places: readonly StaffPhonePlace[]; locale: "en" | "ar"; filter: PlaceFilter; onFilter: (next: PlaceFilter) => void;
  disabled?: boolean; onPick: (place: StaffPhonePlace) => void;
}) {
  const ar = locale === "ar";
  const Forward = ar ? ChevronLeft : ChevronRight;
  const counts = PLACE_TYPES.map((type) => ({ ...type, count: places.filter((place) => placeType(place.businessType) === type.id).length })).filter((type) => type.count);
  const shown = shownPlaces(places, filter.query, filter.type);
  const chip = (id: PlaceType | "all", label: string, count: number) => {
    // While something is typed every name is searched, so "All" is the one lit.
    const on = id === (filter.query.trim() ? "all" : filter.type);
    return (
      <button key={id} type="button" aria-pressed={on} onClick={() => onFilter({ query: "", type: id })}
        className={cn("min-h-11 rounded-xl px-4 text-sm font-medium transition-transform select-none active:scale-[0.97] motion-reduce:transform-none",
          on ? "bg-foreground text-background" : "bg-muted")}>
        {label} <span className={cn("ms-1 tabular-nums", on ? "opacity-80" : "text-muted-foreground")}>{count}</span>
      </button>
    );
  };
  return (
    <div className="grid gap-3 text-start">
      <h1 className="text-center text-xl font-semibold text-balance">{ar ? "لأي نشاط هذا الهاتف؟" : "Which business is this staff phone for?"}</h1>
      {places.length > SEARCH_ABOVE && (
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" dir="auto" autoComplete="off" value={filter.query} aria-label={ar ? "ابحث بالاسم" : "Search by name"}
            placeholder={ar ? "ابحث بالاسم" : "Search by name"} className={cn("h-12 border-0 bg-muted text-base", ar ? "pl-3 pr-10 text-right" : "pl-10 pr-3 text-left")}
            onChange={(event) => onFilter({ query: event.target.value, type: "all" })} />
        </div>
      )}
      {counts.length > 1 && (
        <div role="group" aria-label={ar ? "نوع النشاط" : "Type of business"} className="flex flex-wrap gap-2">
          {chip("all", ar ? "الكل" : "All", places.length)}
          {counts.map((type) => chip(type.id, ar ? type.ar : type.en, type.count))}
        </div>
      )}
      {shown.length ? (
        <ul>
          {shown.map((place) => (
            <li key={place.businessId} className="border-b">
              <button type="button" disabled={disabled} onClick={() => onPick(place)}
                className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-start text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted">
                <span className="min-w-0 break-words"><bdi>{place.name}</bdi></span>
                <Forward aria-hidden="true" className="size-5 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-3 py-6 text-center">
          <p role="status" className="text-sm">{ar ? "لا يوجد نشاط بهذا الاسم." : "No business with that name."}</p>
          <Button type="button" variant="secondary" size="touch" onClick={() => onFilter({ query: "", type: "all" })}>{ar ? "عرض الكل" : "Show all"}</Button>
        </div>
      )}
    </div>
  );
}
