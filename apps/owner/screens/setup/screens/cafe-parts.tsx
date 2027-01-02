// The parts of the "cafe" screen: a box to type in (its name inside it, a pencil at its end), one row of the café's
// details, and the logo and cover. Excludes the screen (cafe.tsx).
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { ChevronDown, ChevronRight, Pencil, type LucideIcon } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { pick } from "../../live-editor/copy";
import { imageUrl, PhotoPicker } from "../../live-editor/editors/photo-picker";
import type { ProfileModel } from "../../live-editor/profile-model";
import { useSetup } from "../step";

export function Box({ id, label, value, dir = "auto", mode = "text", unsure, error, onChange, onBlur }: {
  id: string; label: string; value: string; dir?: "auto" | "ltr" | "rtl"; mode?: "text" | "decimal";
  /** Said under the box while what it holds is not confirmed. */
  unsure?: string | undefined; error?: string | undefined;
  onChange: (input: HTMLInputElement) => void; onBlur?: () => void;
}) {
  return (
    <div className="grid gap-1" data-box={id}>
      <label className={cn("flex min-h-14 items-center gap-2 rounded-2xl border px-3.5 py-1.5 focus-within:ring-3 focus-within:ring-ring/50", (unsure || error) && "border-red-800")}>
        <span className="grid min-w-0 flex-1">
          <span className="text-[13px] text-muted-foreground">{label}</span>
          <input id={`cafe-${id}`} dir={dir} inputMode={mode} enterKeyHint="done" autoComplete="off" value={value} aria-invalid={Boolean(error)}
            className="w-full min-w-0 bg-transparent text-base font-semibold outline-none"
            onChange={(event) => onChange(event.currentTarget)} onBlur={onBlur}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
        </span>
        <Pencil aria-hidden="true" className="size-4 shrink-0" />
      </label>
      {(error || unsure) && <p role="status" className="text-sm text-red-800">{error || unsure}</p>}
    </div>
  );
}

export function Row({ id, icon: Icon, lead, title, sub, warn, open, pencil, stays, onPress, children }: {
  id: string; icon?: LucideIcon; lead?: ReactNode; title: ReactNode; sub?: string | undefined; warn?: string | undefined;
  open: boolean; /** Shows a pencil instead of an arrow, while the photos are read. */ pencil?: boolean;
  /** What is under it stays while the row is closed, for an upload that goes on. */ stays?: boolean; onPress: () => void; children?: ReactNode;
}) {
  return (
    <div className="border-b last:border-b-0" data-row={id}>
      <button type="button" aria-expanded={open} onClick={onPress}
        data-help={id === "name" ? "tour.setup.cafe.name" : id === "place" ? "tour.setup.cafe.place" : id === "photos" ? "tour.setup.cafe.photos" : "tour.setup.cafe.rating"}
        className="flex min-h-14 w-full items-center gap-3 py-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {lead ?? (Icon && <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><Icon className="size-5" /></span>)}
        <span className="grid min-w-0 flex-1 text-start">
          <span className="truncate font-semibold">{title}</span>
          {warn ? <span className="text-sm text-red-800">{warn}</span> : sub && <span className="text-sm break-words text-muted-foreground">{sub}</span>}
        </span>
        {pencil ? <span aria-hidden="true" className="grid size-10 shrink-0 place-content-center rounded-[10px] border"><Pencil className="size-4" /></span>
          : open ? <ChevronDown aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
            : <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground rtl:-scale-x-100" />}
      </button>
      {(open || stays) && children && <div className={cn("grid gap-2 pb-3", !open && "hidden")}>{children}</div>}
    </div>
  );
}

const PHOTOS = ["logo", "cover"] as const;
type Slot = (typeof PHOTOS)[number];

/** The two small pictures a closed row shows. */
export function PhotoLead() {
  const { ctx, model } = useSetup();
  return (
    <span aria-hidden="true" className="flex shrink-0 gap-1">
      {PHOTOS.map((slot) => {
        const url = imageUrl(ctx, model[slot]);
        const shape = cn("size-11 bg-muted object-cover", slot === "logo" ? "rounded-full" : "rounded-xl");
        return url ? <img key={slot} src={url} alt="" className={shape} /> : <span key={slot} className={shape} />;
      })}
    </span>
  );
}

/** The photos taken off on this visit of the screen, kept so that Undo can put them back. */
export type Removed = Partial<Record<Slot, ProfileModel[Slot]>>;

/** Choosing the logo and the cover: the page editor's own photo field (crop, the café's photos, no reading), with "Remove
 *  photo" and its Undo. `onSending` says whether a photo is on its way, so the screen is not left while it is. */
export function PhotoChoice({ removed, onRemoved, onSending }: { removed: Removed; onRemoved: Dispatch<SetStateAction<Removed>>; onSending: (slot: Slot, sending: boolean) => void }) {
  const { ctx, locale, model, update } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const names: Record<Slot, string> = { logo: t("Logo", "الشعار"), cover: t("Cover photo", "صورة الغلاف") };
  const gone: Record<Slot, string> = { logo: t("Logo removed.", "أزيل الشعار."), cover: t("Cover photo removed.", "أزيلت صورة الغلاف.") };
  return (
    <div className="grid gap-3">
      {PHOTOS.map((slot) => {
        const before = removed[slot];
        const empty = !model[slot]?.mediaAssetId && !model[slot]?.src;
        return (
          <div key={slot} className="grid gap-2" data-photo={slot}>
            <PhotoPicker ctx={ctx} slot={slot} removable label={names[slot]} image={model[slot]} alt={model.businessName || names[slot]}
              onChange={(image) => {
                const before = !image.mediaAssetId && !image.src ? model[slot] : undefined;
                onRemoved((now) => ({ ...now, [slot]: before }));
                update((current) => ({ ...current, [slot]: image }));
              }}
              onShown={(_url, sending) => onSending(slot, sending)} />
            {before && empty && (
              <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-muted ps-3 pe-1">
                <span className="text-sm">{gone[slot]}</span>
                <Button type="button" variant="ghost" size="touch" className="font-semibold" data-undo={slot}
                  onClick={() => { update((current) => ({ ...current, [slot]: before })); onRemoved((now) => ({ ...now, [slot]: undefined })); }}>{t("Undo", "تراجع")}</Button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
