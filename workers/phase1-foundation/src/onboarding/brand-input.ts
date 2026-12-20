// Owns the palette list the brand assistant is given, the same for the owner's route (routes/owner-onboarding.ts) and the staff check page
// (routes/staff-ai-check-brand.ts): the active palettes with their two colours. Excludes the questions and the suggestions (brand.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { listProfilePalettes } from "../domain/palettes";
import type { BrandInput } from "./brand";

export async function brandPalettes(db: D1Database): Promise<BrandInput["palettes"]> {
  return (await listProfilePalettes(db, true)).map((palette) => ({ id: palette.id, nameEn: palette.nameEn, primary: palette.primaryColor, secondary: palette.secondaryColor }));
}
