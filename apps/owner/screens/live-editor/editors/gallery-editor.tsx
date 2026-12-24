// Owns the gallery editor: the main photo of a card and its extra photos (at most 14), which the customer sees under it
// in the photo window, two to a row. Reordering cards happens in the section list overview.
// Excludes add and delete of cards (dialog footer) and the photo rules (validation.ts).
import { Button } from "@/apps/shared/components/ui/button";
import { pick } from "../copy";
import { blankImage, replaceItem } from "../model-updates";
import type { GalleryImage, ProfileImage } from "../profile-model";
import { MAX_GALLERY_EXTRAS } from "../validation";
import { PhotoPicker } from "./photo-picker";
import type { EditorProps } from "./types";

export function GalleryEditor({ ctx, model, index, onChange }: EditorProps) {
  const { locale } = ctx;
  const image = index === null ? undefined : model.gallery[index];
  if (index === null || !image) return null;
  const extras = image.extras ?? [];
  const save = (next: GalleryImage) => onChange(replaceItem(model, "gallery", index, next));
  const setExtras = (next: ProfileImage[]) => save({ ...image, extras: next });
  return (
    <div data-help="editor.fields" className="grid gap-5">
      <PhotoPicker
        ctx={ctx}
        slot="gallery"
        label={pick(locale, "Photo", "الصورة")}
        image={image}
        alt={pick(locale, `Gallery photo ${index + 1}`, `صورة ${index + 1} من المعرض`)}
        onChange={(next: ProfileImage) => save({ ...next, ...(image.extras ? { extras: image.extras } : {}) })}
      />
      <p className="text-sm text-muted-foreground">
        {pick(locale, `More photos (${extras.length} of ${MAX_GALLERY_EXTRAS}): shown under this photo when a customer opens it.`,
          `صور إضافية (${extras.length} من ${MAX_GALLERY_EXTRAS}): تظهر تحت هذه الصورة عندما يفتحها العميل.`)}
      </p>
      {extras.map((extra, position) => (
        <div key={position} className="grid gap-2">
          <PhotoPicker
            ctx={ctx}
            slot="gallery"
            label={pick(locale, `More photo ${position + 1}`, `صورة إضافية ${position + 1}`)}
            image={extra}
            alt={pick(locale, `Gallery photo ${index + 1}, more ${position + 1}`, `صورة ${index + 1} من المعرض، إضافية ${position + 1}`)}
            onChange={(next: ProfileImage) => setExtras(extras.map((old, i) => (i === position ? next : old)))}
          />
          <Button type="button" variant="outline" className="h-11" onClick={() => setExtras(extras.filter((_, i) => i !== position))}>
            {pick(locale, "Remove this photo", "إزالة هذه الصورة")}
          </Button>
        </div>
      ))}
      {extras.length < MAX_GALLERY_EXTRAS && (
        <Button type="button" variant="outline" className="h-11" onClick={() => setExtras([...extras, blankImage()])}>
          {pick(locale, "Add a photo under this one", "أضف صورة تحت هذه الصورة")}
        </Button>
      )}
    </div>
  );
}
