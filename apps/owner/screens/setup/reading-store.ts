// Owns what of a reading is kept in the browser, so an owner who stops and comes back does not send the photos again: the
// suggestion, the menu rows, the hours hint, the logo's colours and each photo's name and status (never the photos).
// Under the `nextap.setup.` names that signing out clears. Excludes the reading itself (reading.tsx).
import { clearedAs } from "@/apps/owner/sign-out/device-data";
import type { ReadAddOn } from "@/workers/phase1-foundation/src/onboarding/menu-extras";
import type { MenuReading } from "../onboarding/api";
import type { BrandSuggestion, ResumePhotos, TextFieldKey } from "../onboarding/types";

export type SavedReading = {
  suggestion: BrandSuggestion | null;
  menu: MenuReading | null;
  menuPhotoNames: string[];
  /** Every add-on group read off the menu photos; kept after the rows are in the menu. */
  addOns?: ReadAddOn[];
  hoursHint: string;
  /** Page details that were filled from the photos. */
  found: TextFieldKey[];
  logoColours: string[];
  photos: ResumePhotos;
  /** Photos picked and not saved (not read yet, or uploading): a reload lets the files go, so it says so. */
  lost?: Partial<Record<"logo" | "cover" | "social" | "menu", number>>;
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
