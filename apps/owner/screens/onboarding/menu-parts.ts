// Owns joining menu readings made of different photos, for the new setup (use-photo-intake.ts `manual`): a photo added
// later is read by itself, so only it is paid for. The importer's columns are fixed (onboarding/import-rows.ts), so two
// readings' rows join as they are. Add-ons stay with the pages they were read with.
import type { ReadAddOn } from "@/workers/phase1-foundation/src/onboarding/menu-extras";
import type { MenuReading } from "./api";

/** A group read off the menu that no item carries yet. `dishes`: a later page printed it on these, which the menu already had. */
export type KeptAddOn = ReadAddOn & { dishes?: Array<{ en?: string; ar?: string }> };

type AddOn = NonNullable<MenuReading["addOns"]>[number];

/** Add-on groups of several readings as one list: the same group once, each with its own id (every reading numbers from 1). */
export function joinAddOns<T extends AddOn>(earlier: readonly T[], later: readonly T[]): T[] {
  const groups = new Map([...earlier, ...later].map((addOn) => [JSON.stringify([{ ...addOn.group, id: "" }, addOn.sections, (addOn as { dishes?: unknown }).dishes ?? null]), addOn]));
  return [...groups.values()].map((addOn, index) => ({ ...addOn, group: { ...addOn.group, id: `read-addon-${index + 1}` } }));
}

/** One reading and the photos it was made of, in the order they were sent (`reading.images` is in the same order). */
export type MenuPart = { ids: string[]; reading: MenuReading };

/** Two readings as one, `later` after `earlier`. A dish both hold is made one where the menu takes the rows in
 *  (setup/screens/menu-repeats.ts), so nothing either printed is dropped here. */
export function mergeMenu(earlier: MenuReading, later: MenuReading): MenuReading {
  const lines = (csv: string) => csv.replace(/\n+$/, "");
  return {
    ...later,
    rows: [...earlier.rows, ...later.rows],
    addOns: joinAddOns(earlier.addOns ?? [], later.addOns ?? []),
    images: [...earlier.images, ...later.images],
    // the heading line once; a quoted cell's own line breaks stay where they are
    csv: [lines(earlier.csv), ...lines(later.csv).split("\n").slice(1)].join("\n"),
  };
}

/** What a press reads: the readings that still hold, and the photos not in them. A reading stops holding when a photo
 *  that gave it items was taken away (its rows cannot be told apart), so its other photos are read again. */
export function planMenuRead(parts: readonly MenuPart[], present: readonly string[]): { kept: MenuPart[]; send: string[] } {
  const here = new Set(present);
  const kept = parts.filter((part) => part.ids.every((id, index) => here.has(id) || !part.reading.images[index]?.rows));
  const covered = new Set(kept.flatMap((part) => part.ids));
  return { kept, send: present.filter((id) => !covered.has(id)) };
}

/** Every reading as one menu, without what it said about photos since taken away; null when there is none. */
export function joinMenu(parts: readonly MenuPart[], present: readonly string[]): MenuReading | null {
  const here = new Set(present);
  return parts.reduce<MenuReading | null>((joined, part) => {
    const reading = { ...part.reading, images: part.reading.images.filter((_, index) => here.has(part.ids[index]!)) };
    return joined ? mergeMenu(joined, reading) : reading;
  }, null);
}
