/** Staff editor for page order charges; domain validation remains the shared source of truth. */
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { chooseOnsiteService, isOnsiteServiceKey } from "@/apps/shared/order-charges-service";
import { hasTwoDecimals, validateOrderCharges, type OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { staffApi } from "./staff-api";
import { failed, StaffErrorState, useRequest } from "./staff-state";
import { NoRight, useAllowed } from "./staff-rights";

type Locale = "en" | "ar";
const keys = ["onsite.taxPercent", "onsite.servicePercent", "onsite.serviceFeeMinor", "delivery.taxPercent", "delivery.deliveryFeeMinor", "pickup.taxPercent"] as const;
type Path = typeof keys[number];
/** Typed text per enabled field, so a half-typed value stays visible. */
type Draft = { charges: OrderCharges; enabled: Set<Path>; texts: Partial<Record<Path, string>> };

const splitPath = (path: Path) => path.split(".") as [keyof OrderCharges, string];
/** Fields stored in minor units (EGP x 100) are typed in EGP. */
const isMinor = (path: Path) => path.endsWith("Minor");
const toText = (path: Path, stored: number) => String(isMinor(path) ? stored / 100 : stored);
/** Undefined for empty or non-numeric text, so the field is dropped until a number is typed. */
const toStored = (path: Path, text: string): number | undefined => {
  const n = Number(text);
  if (text.trim() === "" || !Number.isFinite(n)) return undefined;
  return isMinor(path) ? Math.round(n * 100) : n;
};
const decode = (charges: OrderCharges): Draft => {
  const enabled = new Set<Path>();
  const texts: Partial<Record<Path, string>> = {};
  for (const path of keys) {
    const [mode, key] = splitPath(path);
    const stored = (charges[mode] as Record<string, unknown> | undefined)?.[key];
    if (typeof stored === "number") { enabled.add(path); texts[path] = toText(path, stored); }
  }
  return { charges, enabled, texts };
};
/** What the form shows, so Save can stay off until something differs from the saved charges. */
const signature = (draft: Draft) => keys.map((path) => (draft.enabled.has(path) ? `${path}=${(draft.texts[path] ?? "").trim()}` : "")).join("|");

const labels = { en: { title: "Order charges", desc: "Choose charges for each order type. Disabled charges are omitted.", onsite: "On-site", delivery: "Delivery", pickup: "Pickup", tax: "Tax", service: "Service charge", flatService: "Flat service fee", fee: "Delivery fee", save: "Save order charges", percentError: "Enter a percentage greater than 0 and at most 100, with up to 2 decimal places.", feeError: "Enter a positive amount up to EGP 1,000,000.", saved: "Order charges saved to the draft.", unchanged: "Change a charge to save." }, ar: { title: "رسوم الطلب", desc: "اختر الرسوم لكل نوع طلب. لن تُحفظ الرسوم غير المفعّلة.", onsite: "داخل المكان", delivery: "التوصيل", pickup: "الاستلام", tax: "الضريبة", service: "رسوم الخدمة", flatService: "رسوم خدمة ثابتة", fee: "رسوم التوصيل", save: "حفظ رسوم الطلب", percentError: "أدخل نسبة أكبر من 0 وحتى 100، بمنزلتين عشريتين كحد أقصى.", feeError: "أدخل مبلغاً موجباً لا يتجاوز 1,000,000 جنيه.", saved: "تم حفظ رسوم الطلب في المسودة.", unchanged: "غيّر أحد الرسوم لتتمكن من الحفظ." } } as const;

export function StaffOrderChargesEditor({ locale, initial, saved = false, onSave }: { locale: Locale; initial: OrderCharges; saved?: boolean; onSave: (charges: OrderCharges) => Promise<void> }) {
  const canEdit = useAllowed("edit");
  const t = labels[locale];
  const ar = locale === "ar";
  const [draft, setDraft] = useState(() => decode(initial));
  const [error, setError] = useState("");
  const [message, setMessage] = useState<string>(saved ? t.saved : "");
  const [pending, setPending] = useState(false);
  const [savedSignature, setSavedSignature] = useState(() => signature(decode(initial)));
  const changed = signature(draft) !== savedSignature;

  function switchKey(path: Path, checked: boolean, fallback?: number) {
    const [mode, key] = splitPath(path);
    setDraft((old) => {
      const enabled = new Set(old.enabled);
      const texts = { ...old.texts };
      if (checked && mode === "onsite" && isOnsiteServiceKey(key)) {
        // Percent and flat are one choice: enabling one clears the other, since the Worker rejects both.
        for (const other of keys) if (other !== path && other.startsWith("onsite.service")) { enabled.delete(other); delete texts[other]; }
      }
      if (checked) enabled.add(path); else enabled.delete(path);
      if (checked && fallback !== undefined) texts[path] = toText(path, fallback); else delete texts[path];
      const current = { ...(old.charges[mode] ?? {}) } as Record<string, number>;
      let next: Record<string, unknown>;
      if (mode === "onsite" && isOnsiteServiceKey(key)) next = chooseOnsiteService(current, key, checked ? fallback : undefined);
      else { next = { ...current }; if (checked && fallback !== undefined) next[key] = fallback; else delete next[key]; }
      const charges = { ...old.charges, [mode]: Object.keys(next).length ? next : undefined } as OrderCharges;
      return { charges, enabled, texts };
    });
  }

  function setValue(path: Path, text: string) {
    const [mode, key] = splitPath(path);
    const stored = toStored(path, text);
    setDraft((old) => {
      const current = { ...(old.charges[mode] ?? {}) } as Record<string, number>;
      if (stored === undefined) delete current[key]; else current[key] = stored;
      return { ...old, charges: { ...old.charges, [mode]: current } as OrderCharges, texts: { ...old.texts, [path]: text } };
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    for (const path of draft.enabled) {
      const text = draft.texts[path] ?? "";
      const n = Number(text);
      const invalid = text.trim() === "" || !Number.isFinite(n) || (isMinor(path) ? n <= 0 || n > 1_000_000 : n <= 0 || n > 100 || !hasTwoDecimals(n));
      if (invalid) { setError(isMinor(path) ? t.feeError : t.percentError); return; }
    }
    try {
      validateOrderCharges(draft.charges);
      setPending(true);
      await onSave(draft.charges);
      setSavedSignature(signature(draft));
      setMessage(t.saved);
    } catch (cause) {
      setError(failed(cause).message);
    } finally {
      setPending(false);
    }
  }

  const rows = [
    { mode: "onsite", name: t.onsite, items: [["onsite.taxPercent", t.tax, 14], ["onsite.servicePercent", t.service, 12], ["onsite.serviceFeeMinor", t.flatService, 1000]] },
    { mode: "delivery", name: t.delivery, items: [["delivery.taxPercent", t.tax, 14], ["delivery.deliveryFeeMinor", t.fee, undefined]] },
    { mode: "pickup", name: t.pickup, items: [["pickup.taxPercent", t.tax, 14]] },
  ] as const;

  return (
    <Card>
      <CardHeader><CardTitle>{t.title}</CardTitle><CardDescription>{t.desc}</CardDescription></CardHeader>
      <CardContent>
        <form className="grid gap-4" onSubmit={submit}>
          {rows.map((row) => (
            <fieldset key={row.mode} className="grid gap-2 rounded-md border p-3">
              <legend className="px-1 text-sm font-semibold">{row.name}</legend>
              {row.items.map(([path, label, fallback]) => {
                const key = path as Path;
                const enabled = draft.enabled.has(key);
                const id = `staff-charge-${key.replaceAll(".", "-")}`;
                const unit = isMinor(key) ? "EGP" : "%";
                return (
                  <div className="grid gap-2 sm:grid-cols-[1fr_2fr]" key={key}>
                    <label className="flex items-center gap-2 text-sm" htmlFor={`${id}-enabled`}>
                      <input id={`${id}-enabled`} type="checkbox" checked={enabled} onChange={(event) => switchKey(key, event.target.checked, fallback)} />
                      {label}
                    </label>
                    {enabled && (
                      <label className="flex items-center gap-2" htmlFor={id}>
                        <Input id={id} type="number" min="0.01" max={isMinor(key) ? 1000000 : 100} step="0.01" value={draft.texts[key] ?? ""} onChange={(event) => setValue(key, event.target.value)} aria-describedby={`${id}-unit`} />
                        <span id={`${id}-unit`}>{unit}</span>
                      </label>
                    )}
                  </div>
                );
              })}
            </fieldset>
          ))}
          <Button type="submit" disabled={!canEdit || pending || !changed} aria-describedby={changed ? undefined : "staff-charges-unchanged"}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : t.save}</Button>
          {!changed && !message && <p id="staff-charges-unchanged" className="text-xs text-muted-foreground">{t.unchanged}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
        <NoRight right="edit" does={["change order charges", "بتغيير رسوم الطلب"]} locale={locale} /></form>
      </CardContent>
    </Card>
  );
}

export function StaffOrderChargesControl({ businessId, pageId, locale, saved, onSaved }: { businessId: string; pageId: string; locale: Locale; saved: boolean; onSaved: () => void }) {
  const data = useRequest((signal) => staffApi.orderCharges(businessId, pageId, signal), `order-charges:${businessId}:${pageId}`);
  const [revision, setRevision] = useState(0);
  useEffect(() => { if (data.state.status === "success") setRevision(data.state.data.draftRevision); }, [data.state]);
  if (data.state.status === "error") return <Card><CardHeader><CardTitle>{labels[locale].title}</CardTitle></CardHeader><CardContent><StaffErrorState error={data.state.error} locale={locale} onRetry={data.reload} /></CardContent></Card>;
  if (data.state.status !== "success") return null;
  return <StaffOrderChargesEditor key={`${pageId}:${revision}`} locale={locale} saved={saved} initial={data.state.data.orderCharges} onSave={async (charges) => { const result = await staffApi.saveOrderCharges(businessId, pageId, { expectedRevision: revision, orderCharges: charges }); setRevision(result.data.draftRevision); onSaved(); }} />;
}
