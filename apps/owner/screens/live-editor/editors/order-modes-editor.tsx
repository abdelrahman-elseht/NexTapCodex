// Owns "Order types and times": loading the page's order types and ordering times, holding the owner's changes and saving
// both in one draft write (PUT /order-modes, which also moves the profile draft revision). At least one type stays on.
// Excludes what is drawn (order-types-form.tsx), the working out (order-times-model.ts), order charges
// (order-charges-editor.tsx) and the preset itself.
import { useEffect, useState } from "react";
import { OwnerConflictError, ownerGet, ownerPut } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { ownerStopsSource } from "@/apps/owner/order-stops/sources";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import type { OrderStops } from "@/workers/phase1-foundation/src/domain/order-stops";
import type { OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";
import { pick } from "../copy";
import type { ProfileModel } from "../profile-model";
import { EditorFooter } from "./editor-footer";
import { OrderTypesForm } from "./order-types-form";
import { MAX_BUFFER, ORDER_MODES, timesToSave, typeTimes, type OrderMode, type TypeTimes } from "./order-times-model";
import type { EditorContext } from "./photo-picker";

/** What the save moved in the draft, for the screen's copy of it (its next save writes the whole profile). */
export type OrderModesPatch = Pick<ProfileModel, "orderModes" | "orderTimes">;

type Props = {
  ctx: EditorContext;
  onDraftRevision: (revision: number, patch?: OrderModesPatch) => void;
  onSaved: () => void;
  onCancel: () => void;
  /** The way to the opening hours, offered when the page has none. */
  onOpenHours?: (() => void) | undefined;
};

export function OrderModesEditor({ ctx, onDraftRevision, onSaved, onCancel, onOpenHours }: Props) {
  const { locale } = ctx;
  const [loaded, setLoaded] = useState<OwnerOrderModes | null>(null);
  const [selected, setSelected] = useState<OrderMode[]>([]);
  const [forms, setForms] = useState<Partial<Record<OrderMode, TypeTimes>>>({});
  const [stops, setStops] = useState<OrderStops>({});
  const [lastOn, setLastOn] = useState<OrderMode | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    ownerGet<OwnerOrderModes>(ctx.businessId, ctx.pageId, "/order-modes")
      .then((value) => {
        if (cancelled) return;
        setLoaded(value);
        setSelected(value.orderModes);
        setForms(Object.fromEntries(ORDER_MODES.filter((mode) => value.presetOrderModes.includes(mode))
          .map((mode) => [mode, typeTimes(value.orderTimes[mode])])));
      })
      .catch((reason: unknown) => { if (!cancelled) setError(asError(reason).message); });
    // Only for the "Stopped" mark; a page that cannot stop orders (or a failed read) shows none.
    ownerStopsSource(ctx.businessId, ctx.pageId).read().then((reply) => { if (!cancelled && "data" in reply) setStops(reply.data.stops ?? {}); }, () => undefined);
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  if (!loaded) {
    return error
      ? <p role="alert" className="px-4 py-4 text-sm text-destructive">{error}</p>
      : <p role="status" className="px-4 py-4 text-sm text-muted-foreground">{pick(locale, "Loading order types", "جار تحميل أنواع الطلب")}</p>;
  }

  const toSave: OrderTimes | null = timesToSave(loaded.orderTimes, forms);

  function turn(mode: OrderMode, on: boolean) {
    if (!on && selected.length === 1 && selected[0] === mode) return setLastOn(mode);
    setLastOn(null);
    setSelected(ORDER_MODES.filter((entry) => entry === mode ? on : selected.includes(entry)));
  }

  async function save(): Promise<boolean> {
    if (!toSave) return false;
    setSaving(true);
    setError(null);
    try {
      const result = await ownerPut<{ draftRevision: number; orderModes: OrderMode[]; orderTimes: OrderTimes }>(ctx.businessId, ctx.pageId, "/order-modes",
        { expectedRevision: loaded!.draftRevision, orderModes: selected, orderTimes: toSave });
      onDraftRevision(result.draftRevision, { orderModes: result.orderModes, orderTimes: result.orderTimes });
      onSaved();
      return true;
    } catch (reason) {
      setError(reason instanceof OwnerConflictError
        ? pick(locale, "The page changed in another tab. Close and open this again.", "الصفحة اتغيرت في تبويب تاني. اقفل ده وافتحه تاني.")
        : asError(reason).message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 max-[359px]:px-2">
        {/* the lesson marker is inside the list, so Help scrolls this list and not the page behind the window */}
        <div data-help="order.types">
          <OrderTypesForm locale={locale} data={loaded} selected={selected} forms={forms} stops={stops} now={now} lastOn={lastOn} onTurn={turn}
            onTimes={(mode, patch) => setForms((current) => ({ ...current, [mode]: { ...(current[mode] ?? typeTimes(undefined)), ...patch } }))}
            onOpenHours={onOpenHours} />
          {error && <p role="alert" className="pt-3 text-sm text-destructive">{error}</p>}
        </div>
      </div>
      <EditorFooter locale={locale} canDelete={false} onCancel={onCancel} onDone={() => (saving ? undefined : save())} onDelete={() => undefined}
        error={toSave ? null : pick(locale, `Minutes are a number from 0 to ${MAX_BUFFER}.`, `الدقايق رقم من 0 لـ ${MAX_BUFFER}.`)} />
    </>
  );
}
