// Owns what of a reading is kept in the browser, so an owner who stops and comes back does not send the photos again: the
// suggestion, the menu rows, the hours hint, the logo's colours and each photo's name and status (never the photos).
// Under the `nextap.setup.` names that signing out clears. Excludes the reading itself (reading.tsx).
import { clearedAs } from "@/apps/owner/sign-out/device-data";
import type { MenuReading } from "../onboarding/api";
import type { BrandSuggestion, ResumePhotos, TextFieldKey } from "../onboarding/types";

export type SavedReading = {
  suggestion: BrandSuggestion | null;
  menu: MenuReading | null;
  menuPhotoNames: string[];
  hoursHint: string;
  /** Page details that were filled from the photos. */
  found: TextFieldKey[];
  logoColours: string[];
  photos: ResumePhotos;
};

export const nothingSaved = (): SavedReading => ({ suggestion: null, menu: null, menuPhotoNames: [], hoursHint: "", found: [], logoColours: [], photos: {} });

type Store = Pick<Storage, "getItem" | "setItem">;
const keyOf = (businessId: string, pageId: string) => `nextap.setup.reading.${businessId}.${pageId}`;

export function readSaved(store: Store | null, businessId: string, pageId: string): SavedReading {
  try {
    const text = store?.getItem(keyOf(businessId, pageId));
    return text ? { ...nothingSaved(), ...(JSON.parse(text) as Partial<SavedReading>) } : nothingSaved();
  } catch { return nothingSaved(); }
}

export function writeSaved(store: Store | null, businessId: string, pageId: string, saved: SavedReading): void {
  if (clearedAs() === "all") return;
  try { store?.setItem(keyOf(businessId, pageId), JSON.stringify(saved)); } catch { /* full or blocked: the reading stays for this visit */ }
}

/** Two menu readings as one: `later` is pages added after `earlier` was read, when its photos are no longer held. */
export function mergeMenu(earlier: MenuReading, later: MenuReading): MenuReading {
  const rowsOfCsv = later.csv.split("\n").slice(1).join("\n");
  return {
    ...later,
    rows: [...earlier.rows, ...later.rows],
    addOns: [...(earlier.addOns ?? []), ...(later.addOns ?? [])],
    images: [...earlier.images, ...later.images],
    csv: rowsOfCsv ? `${earlier.csv.replace(/\n+$/, "")}\n${rowsOfCsv}` : earlier.csv,
  };
}
