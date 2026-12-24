// Owns the branch editor: name, address, an optional map link, and where a tap on the card goes (the map or another link).
// Excludes add and delete (dialog footer) and the field rules (validation.ts). Branch phone numbers are not in the profile model.
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { replaceItem } from "../model-updates";
import type { ProfileBranch } from "../profile-model";
import { TEXT_LIMITS } from "../text-limits";
import { AutoTextarea, Field, Segmented } from "./controls";
import type { EditorProps } from "./types";

export function BranchEditor({ ctx, model, index, onChange }: EditorProps) {
  const { locale } = ctx;
  const branch = index === null ? undefined : model.branches[index];
  if (index === null || !branch) return null;
  const patch = (next: Partial<ProfileBranch>) => onChange(replaceItem(model, "branches", index, { ...branch, ...next }));
  const linkMode = branch.tapTo === "link";
  return (
    <div data-help="editor.fields" className="grid gap-5">
      <Field id="branch-name" label={pick(locale, "Branch name", "اسم الفرع")} counter={{ value: branch.name, max: TEXT_LIMITS.locationName.max }}>
        <Input id="branch-name" className="h-11 text-base" value={branch.name} onChange={(event) => patch({ name: event.target.value })} />
      </Field>
      <Field id="branch-address" label={pick(locale, "Address", "العنوان")} counter={{ value: branch.address, max: TEXT_LIMITS.locationAddress.max }}>
        <AutoTextarea id="branch-address" rows={2} value={branch.address} onChange={(event) => patch({ address: event.target.value })} />
      </Field>
      <Field id="branch-map" label={pick(locale, "Map link", "رابط الخريطة")} hint={pick(locale, "Paste a Google Maps link so customers can get directions.", "الصق رابط خرائط Google ليحصل العملاء على الاتجاهات.")}>
        <Input id="branch-map" type="url" inputMode="url" dir="ltr" autoComplete="off" className="h-11 text-base" value={branch.directionsHref} onChange={(event) => patch({ directionsHref: event.target.value })} />
      </Field>
      <div className="grid gap-2">
        <span className="text-sm font-medium">{pick(locale, "A tap on this branch opens", "الضغط على هذا الفرع يفتح")}</span>
        <Segmented<"maps" | "link">
          label={pick(locale, "A tap on this branch opens", "الضغط على هذا الفرع يفتح")}
          value={linkMode ? "link" : "maps"}
          options={[{ value: "maps", label: pick(locale, "Google Maps", "خرائط Google") }, { value: "link", label: pick(locale, "Another link", "رابط آخر") }]}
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
