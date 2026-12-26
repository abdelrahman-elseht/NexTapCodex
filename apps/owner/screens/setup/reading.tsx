// Owns what was read from the owner's photos, for the screens that show it (piece A of docs/specs/ui-refactor/ONBOARDING.md
// fills this: the uploads and the reading live here, above the screens, so a reading goes on while the owner moves on).
// Until then nothing has been read, and every screen takes its without-photos way.
import { createContext, useContext, type ReactNode } from "react";
import type { MenuReading } from "../onboarding/api";
import type { BrandSuggestion } from "../onboarding/types";

export type Reading = {
  /** The menu photos' reading, waiting to be taken into the menu; null when there is none. */
  menu: MenuReading | null;
  menuPhotoNames: string[];
  /** Colours, voices, services and About the reader suggests. */
  suggestion: BrandSuggestion | null;
  /** Photos are still being read. */
  busy: boolean;
};

const NOTHING: Reading = { menu: null, menuPhotoNames: [], suggestion: null, busy: false };
const ReadingContext = createContext<Reading>(NOTHING);
export const useReading = () => useContext(ReadingContext);

export function ReadingProvider({ children }: { children: ReactNode }) {
  return <ReadingContext.Provider value={NOTHING}>{children}</ReadingContext.Provider>;
}
