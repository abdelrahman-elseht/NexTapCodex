// Owns the gallery editor: one photo per card. Reordering happens in the section list overview.
// Excludes add and delete (dialog footer) and the photo rule (validation.ts).
import { pick } from "../copy";
import { replaceItem } from "../model-updates";
import type { ProfileImage } from "../profile-model";
import { PhotoPicker } from "./photo-picker";
import type { EditorProps } from "./types";

export function GalleryEditor({ ctx, model, index, onChange }: EditorProps) {
  const { locale } = ctx;
  const image = index === null ? undefined : model.gallery[index];
  if (index === null || !image) return null;
  return (
    <PhotoPicker
      ctx={ctx}
      slot="gallery"
      label={pick(locale, "Photo", "الصورة")}
      image={image}
      alt={pick(locale, `Gallery photo ${index + 1}`, `صورة ${index + 1} من المعرض`)}
      onChange={(next: ProfileImage) => onChange(replaceItem(model, "gallery", index, next))}
    />
  );
}
