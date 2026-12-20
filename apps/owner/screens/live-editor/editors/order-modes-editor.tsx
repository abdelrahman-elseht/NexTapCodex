// Owns the order types editor: toggles for on-site, pickup and delivery, limited to the business type preset. Keeps at least one on.
// Excludes order charges (order-charges-editor.tsx) and the preset itself. Saves through PUT /order-modes, which also moves the profile draft revision.
import { useEffect, useState } from "react";
import { OwnerConflictError, ownerGet, ownerPut } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { pick } from "../copy";
import { Chips } from "./controls";
import { EditorFooter } from "./editor-footer";
import type { EditorContext } from "./photo-picker";
import { HelpInline } from "../../../help/help-inline";

type OrderMode = "onsite" | "pickup" | "delivery";
type OrderModes = { draftRevision: number; presetOrderModes: OrderMode[]; orderModes: OrderMode[] };

const LABELS: Record<OrderMode, [string, string]> = {
  onsite: ["On-site", "في المكان"],
  pickup: ["Pickup", "استلام"],
  delivery: ["Delivery", "توصيل"],
};
const ORDER: OrderMode[] = ["onsite", "pickup", "delivery"];

type Props = { ctx: EditorContext; onDraftRevision: (revision: number) => void; onSaved: () => void; onCancel: () => void };

export function OrderModesEditor({ ctx, onDraftRevision, onSaved, onCancel }: Props) {
  const { locale } = ctx;
  const [loaded, setLoaded] = useState<OrderModes | null>(null);
  const [selected, setSelected] = useState<OrderMode[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    ownerGet<OrderModes>(ctx.businessId, ctx.pageId, "/order-modes")
      .then((value) => {
        if (cancelled) return;
        setLoaded(value);
        setSelected(value.orderModes);
      })
      .catch((reason: unknown) => { if (!cancelled) setError(asError(reason).message); });
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  if (!loaded) return error ? <p role="alert" className="px-4 py-4 text-sm text-destructive">{error}</p> : <p role="status" className="px-4 py-4 text-sm text-muted-foreground">{pick(locale, "Loading order types", "جار تحميل أنواع الطلب")}</p>;

  const offered = ORDER.filter((mode) => loaded.presetOrderModes.includes(mode));
  const labelOf = (mode: OrderMode) => pick(locale, LABELS[mode][0], LABELS[mode][1]);
  const unavailable = ORDER.filter((mode) => !loaded.presetOrderModes.includes(mode)).map(labelOf).join(", ");

  function toggle(mode: OrderMode) {
    if (selected.includes(mode) && selected.length === 1) {
      setError(pick(locale, "Keep at least one order type on.", "أبقِ نوع طلب واحدًا على الأقل مفعّلًا."));
      return;
    }
    setError(null);
    setSelected(selected.includes(mode) ? selected.filter((entry) => entry !== mode) : ORDER.filter((entry) => entry === mode || selected.includes(entry)));
  }

  async function save() {
    if (selected.length === 0) return setError(pick(locale, "Choose at least one order type.", "اختر نوع طلب واحدًا على الأقل."));
    try {
      const result = await ownerPut<{ draftRevision: number }>(ctx.businessId, ctx.pageId, "/order-modes", { expectedRevision: loaded!.draftRevision, orderModes: selected });
      onDraftRevision(result.draftRevision);
      onSaved();
    } catch (reason) {
      setError(reason instanceof OwnerConflictError
        ? pick(locale, "The page changed in another tab. Close and open this again.", "تغيرت الصفحة في تبويب آخر. أغلق هذا ثم افتحه مرة أخرى.")
        : asError(reason).message);
    }
  }

  return (
    <>
      <div className="grid gap-3 px-4 py-4">
        <HelpInline topic="order-types" locale={locale} />
        {offered.length === 0 ? (
          <p className="text-sm text-muted-foreground">{pick(locale, "This business type offers no order types.", "لا يقدم نوع النشاط هذا أنواع طلب.")}</p>
        ) : (
          <Chips
            label={pick(locale, "Order types on this page", "أنواع الطلب في هذه الصفحة")}
            selected={selected}
            options={offered.map((mode) => ({ value: mode, label: labelOf(mode) }))}
            onToggle={toggle}
          />
        )}
        {unavailable && <p className="text-sm text-muted-foreground">{pick(locale, `${unavailable} is not offered for this type.`, `${unavailable} غير متاح لهذا النوع.`)}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <EditorFooter locale={locale} error={null} canDelete={false} onCancel={onCancel} onDone={() => void save()} onDelete={() => undefined} />
    </>
  );
}
