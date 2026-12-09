// Owns the branch editor: name, address, and an optional map link.
// Excludes add and delete (dialog footer) and the field rules (validation.ts). Branch phone numbers are not in the profile model.
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { replaceItem } from "../model-updates";
import type { ProfileBranch } from "../profile-model";
import { TEXT_LIMITS } from "../text-limits";
import { AutoTextarea, Field } from "./controls";
import type { EditorProps } from "./types";

export function BranchEditor({ ctx, model, index, onChange }: EditorProps) {
  const { locale } = ctx;
  const branch = index === null ? undefined : model.branches[index];
  if (index === null || !branch) return null;
  const patch = (next: Partial<ProfileBranch>) => onChange(replaceItem(model, "branches", index, { ...branch, ...next }));
  return (
    <div className="grid gap-5">
      <Field id="branch-name" label={pick(locale, "Branch name", "اسم الفرع")} counter={{ value: branch.name, max: TEXT_LIMITS.locationName.max }}>
        <Input id="branch-name" className="h-11 text-base" value={branch.name} onChange={(event) => patch({ name: event.target.value })} />
      </Field>
      <Field id="branch-address" label={pick(locale, "Address", "العنوان")} counter={{ value: branch.address, max: TEXT_LIMITS.locationAddress.max }}>
        <AutoTextarea id="branch-address" rows={2} value={branch.address} onChange={(event) => patch({ address: event.target.value })} />
      </Field>
      <Field id="branch-map" label={pick(locale, "Map link", "رابط الخريطة")} hint={pick(locale, "Paste a Google Maps link so customers can get directions.", "الصق رابط خرائط Google ليحصل العملاء على الاتجاهات.")}>
        <Input id="branch-map" type="url" inputMode="url" dir="ltr" autoComplete="off" className="h-11 text-base" value={branch.directionsHref} onChange={(event) => patch({ directionsHref: event.target.value })} />
      </Field>
    </div>
  );
}
