// Owns the fields of one location card: photo, name, address, an optional map link, and where a tap on the card goes (the
// map or another link). Excludes add, move, remove and saving (../lists/) and the field rules (validation.ts). Branch
// phone numbers are not in the profile model.
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { replaceItem } from "../model-updates";
import type { ProfileBranch } from "../profile-model";
import { TEXT_LIMITS } from "../text-limits";
import { AutoTextarea, Field, Segmented } from "./controls";
import { PhotoPicker } from "./photo-picker";
import type { EditorProps } from "./types";

export function BranchEditor({ ctx, model, index, onChange }: EditorProps) {
  const { locale } = ctx;
  const branch = index === null ? undefined : model.branches[index];
  if (index === null || !branch) return null;
  const patch = (next: Partial<ProfileBranch>) => onChange(replaceItem(model, "branches", index, { ...branch, ...next }));
  const linkMode = branch.tapTo === "link";
  const own = branch.image?.src || branch.image?.mediaAssetId ? branch.image : null;
  // With no photo of its own the card on the page shows the cover, so the box does too.
  const cover = model.cover.src || model.cover.mediaAssetId ? model.cover : null;
  const usesCover = () => {
    const next = { ...branch };
    delete next.image;
    onChange(replaceItem(model, "branches", index, next));
  };
  return (
    <div className="grid gap-4">
      <PhotoPicker
        ctx={ctx}
        slot="branch"
        look="tile"
        caption
        label={pick(locale, "Photo", "الصورة")}
        image={own ?? cover}
        alt={branch.name.trim() || pick(locale, "Location photo", "صورة الفرع")}
        onChange={(image) => patch({ image })}
        beside={<>
          <Field id="branch-name" label={pick(locale, "Name", "الاسم")} counter={{ value: branch.name, max: TEXT_LIMITS.locationName.max }}>
            <Input id="branch-name" dir="auto" className="h-11 text-base" value={branch.name} onChange={(event) => patch({ name: event.target.value })} />
          </Field>
          <Field id="branch-address" label={pick(locale, "Address", "العنوان")} counter={{ value: branch.address, max: TEXT_LIMITS.locationAddress.max }}>
            <AutoTextarea id="branch-address" dir="auto" rows={1} value={branch.address} onChange={(event) => patch({ address: event.target.value })} />
          </Field>
        </>}
      />
      {own ? (
        <Button type="button" variant="link" className="min-h-11 justify-self-start px-0 underline" onClick={usesCover}>{pick(locale, "Use the cover photo instead", "استخدم صورة الغلاف بدلًا منها")}</Button>
      ) : (
        <p className="text-xs text-muted-foreground">{pick(locale, "Your cover photo shows until you choose one.", "تظهر صورة الغلاف حتى تختار صورة.")}</p>
      )}
      <Field id="branch-map" label={pick(locale, "Map link (paste from Google Maps)", "رابط الخريطة (انسخه من خرائط Google)")}>
        <Input id="branch-map" type="url" inputMode="url" dir="ltr" autoComplete="off" className="h-11 text-base" value={branch.directionsHref} onChange={(event) => patch({ directionsHref: event.target.value })} />
      </Field>
      <div data-help="tour.branch.opens" className="grid gap-2">
        <span className="text-sm font-medium">{pick(locale, "A press on this location opens", "الضغط على هذا الفرع يفتح")}</span>
        <Segmented<"maps" | "link">
          label={pick(locale, "A press on this location opens", "الضغط على هذا الفرع يفتح")}
          value={linkMode ? "link" : "maps"}
          options={[{ value: "maps", label: pick(locale, "The map", "الخريطة") }, { value: "link", label: pick(locale, "Another link", "رابط آخر") }]}
          onChange={(next) => patch({ tapTo: next })}
        />
      </div>
      {linkMode && (
        <Field id="branch-link" label={pick(locale, "Link", "الرابط")} hint={pick(locale, "A social page, a website, or this branch's NexTap page.", "صفحة تواصل اجتماعي أو موقع أو صفحة NexTap الخاصة بهذا الفرع.")}>
          <Input id="branch-link" type="url" inputMode="url" dir="ltr" autoComplete="off" placeholder="https://" className="h-11 text-base" value={branch.linkHref ?? ""} onChange={(event) => patch({ linkHref: event.target.value })} />
        </Field>
      )}
    </div>
  );
}
