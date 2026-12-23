// The Help pictures as the app loads them. Each file keeps a content hash in its built name (/assets/, cached for a year,
// replaced by a new name), stays out of the precache list (JS and CSS only) and is downloaded only when it is shown.
import type { Picture } from "../types";
import { screenShotName } from "./names";
import { PICTURE_SIZES } from "./record";

// `no-inline`: a small picture must stay a file, never text inside the app's code.
const files = import.meta.glob<string>("./*.webp", { eager: true, query: "?url&no-inline", import: "default" });

export function picture(name: string): Picture | undefined {
  const size = PICTURE_SIZES[name];
  const en = files[`./${name}.en.webp`];
  const ar = files[`./${name}.ar.webp`];
  return size && en && ar ? { width: size[0], height: size[1], src: { en, ar } } : undefined;
}

export const screenPicture = (screen: string) => picture(screenShotName(screen));
