// Owns the Wi-Fi editor: the network (name, password or open network) above the visitor form.
// Excludes visitor submissions and leads. Network saves PUT /wifi-network with the QR SVG generated in this browser (wifi-qr-svg.ts); the form saves PUT /wifi-form.
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerAccessError, OwnerConflictError, ownerGet, ownerPut } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { plainDigits, readWhole } from "@/apps/owner/number-text";
import { pick, type Locale } from "../copy";
import { Field, Segmented, SwitchRow } from "./controls";
import { EditorFooter } from "./editor-footer";
import type { EditorContext } from "./photo-picker";
import { renderWifiQrSvg } from "./wifi-qr-svg";

const daysOk = (days: number) => Number.isInteger(days) && days >= 1 && days <= 7;
const daysError = (locale: Locale) => pick(locale, "Keep visitor data from 1 to 7 days.", "احتفظ ببيانات الزوار من 1 إلى 7 أيام.");

type FieldType = "text" | "email" | "phone" | "number";
type WifiField = { name: string; type: FieldType; required: boolean; label: string };
type WifiForm = { revision: number; assigned: boolean; enabled: boolean; retentionDays: number; fields: WifiField[] };
type WifiNetwork = { draftRevision: number; entitled: boolean; ssid: string; password: string | null };

const MAX_FIELDS = 20;

/** Comparable network state: an open network stores no password, whatever the field held. */
function networkKey(network: WifiNetwork, isOpen: boolean): string {
  return JSON.stringify({ ssid: network.ssid.trim(), password: isOpen ? null : network.password ?? "" });
}
const TYPES: Array<{ value: FieldType; en: string; ar: string }> = [
  { value: "text", en: "Text", ar: "نص" },
  { value: "phone", en: "Phone", ar: "هاتف" },
  { value: "email", en: "Email", ar: "بريد" },
  { value: "number", en: "Number", ar: "رقم" },
];

/** The generator only throws on a payload no QR version can hold; the save then goes through without a stored code. */
function renderWifiQrSvgSafely(ssid: string, password: string | null): string | null {
  try { return renderWifiQrSvg(ssid, password); } catch { return null; }
}

type Props = { ctx: EditorContext; onDraftRevision: (revision: number) => void; onSaved: () => void; onCancel: () => void };

/** One plain sentence for each Wi-Fi failure; anything unknown keeps the shared message. */
function wifiErrorMessage(error: unknown, locale: Locale): string {
  if (error instanceof OwnerConflictError) return pick(locale, "The page changed in another tab. Close and open the Wi-Fi editor again.", "تغيرت الصفحة في تبويب آخر. أغلق محرر الواي فاي ثم افتحه مرة أخرى.");
  if (error instanceof OwnerAccessError && error.code === "wifi_leads_not_entitled") return pick(locale, "Visitor Wi-Fi is not included in your plan.", "الواي فاي للزوار غير مشمول في خطتك.");
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "invalid_wifi_network") return pick(locale, "Enter a network name from 1 to 32 characters.", "أدخل اسم شبكة من 1 إلى 32 حرفًا.");
  if (code === "invalid_wifi_password") return pick(locale, "Use a password of 8 to 63 characters, or turn on open network.", "استخدم كلمة مرور من 8 إلى 63 حرفًا، أو فعّل الشبكة المفتوحة.");
  return asError(error).message;
}

export function WifiFormEditor({ ctx, onDraftRevision, onSaved, onCancel }: Props) {
  const { locale } = ctx;
  const [form, setForm] = useState<WifiForm | null>(null);
  const [network, setNetwork] = useState<WifiNetwork | null>(null);
  const [initialForm, setInitialForm] = useState("");
  const [initialNetwork, setInitialNetwork] = useState("");
  const [open, setOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The retention box as typed; null shows the stored number of days.
  const [daysTyped, setDaysTyped] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      ownerGet<WifiForm>(ctx.businessId, ctx.pageId, "/wifi-form"),
      ownerGet<WifiNetwork>(ctx.businessId, ctx.pageId, "/wifi-network"),
    ])
      .then(([formValue, networkValue]) => {
        if (cancelled) return;
        setForm(formValue);
        setInitialForm(JSON.stringify(formValue));
        setNetwork(networkValue);
        // A saved network without a password is open; a network that was never set up starts with a password, the safer choice.
        const isOpen = networkValue.password === null && networkValue.ssid.trim() !== "";
        setOpen(isOpen);
        setInitialNetwork(networkKey(networkValue, isOpen));
      })
      .catch((reason: unknown) => { if (!cancelled) setLoadError(asError(reason).message); });
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  if (loadError) return <p role="alert" className="px-4 py-4 text-sm text-destructive">{loadError}</p>;
  if (!form || !network) return <p role="status" className="px-4 py-4 text-sm text-muted-foreground">{pick(locale, "Loading Wi-Fi", "جار تحميل الواي فاي")}</p>;

  const setField = (patch: Partial<WifiForm>) => setForm({ ...form!, ...patch });
  const updateField = (index: number, patch: Partial<WifiField>) => setField({ fields: form!.fields.map((field, i) => (i === index ? { ...field, ...patch } : field)) });
  const move = (index: number, step: -1 | 1) => {
    const target = index + step;
    if (target < 0 || target >= form!.fields.length) return;
    const fields = [...form!.fields];
    [fields[index], fields[target]] = [fields[target]!, fields[index]!];
    setField({ fields });
  };
  async function save() {
    const refuse = (message: string) => { setError(message); return false; };
    const ssid = network!.ssid.trim();
    if (ssid.length < 1 || ssid.length > 32) return refuse(pick(locale, "Enter a network name from 1 to 32 characters.", "أدخل اسم شبكة من 1 إلى 32 حرفًا."));
    const password = open ? null : network!.password ?? "";
    if (!open && ((password ?? "").length < 8 || (password ?? "").length > 63)) return refuse(pick(locale, "Use a password of 8 to 63 characters, or turn on open network.", "استخدم كلمة مرور من 8 إلى 63 حرفًا، أو فعّل الشبكة المفتوحة."));
    if (form!.fields.some((field) => !field.label.trim())) return refuse(pick(locale, "Each visitor field needs a label.", "كل حقل للزائر يحتاج إلى عنوان."));
    if (!daysOk(form!.retentionDays)) return refuse(daysError(locale));
    setError(null);
    try {
      if (networkKey(network!, open) !== initialNetwork) {
        // The code is generated once per saved network. If generation fails, the network still saves without it and the customer page draws the code.
        const qrSvg = renderWifiQrSvgSafely(ssid, open ? null : password);
        const saved = await ownerPut<{ draftRevision: number }>(ctx.businessId, ctx.pageId, "/wifi-network", {
          expectedRevision: network!.draftRevision,
          ssid,
          password,
          qrSvg,
        });
        onDraftRevision(saved.draftRevision);
        setInitialNetwork(networkKey({ ...network!, ssid, password: password ?? null }, open));
        setNetwork({ ...network!, ssid, password, draftRevision: saved.draftRevision });
      }
      if (JSON.stringify(form) !== initialForm) {
        await ownerPut(ctx.businessId, ctx.pageId, "/wifi-form", {
          expectedRevision: form!.revision,
          enabled: form!.enabled,
          retentionDays: form!.retentionDays,
          fields: form!.fields.map((field) => ({ ...field, label: field.label.trim() })),
        });
      }
      onSaved();
      return true;
    } catch (reason) {
      return refuse(wifiErrorMessage(reason, locale));
    }
  }

  return (
    <>
      <div className="grid gap-5 px-4 py-4">
        <section className="grid gap-3" aria-labelledby="wifi-network-heading" data-help="wifi.section">
          <h3 id="wifi-network-heading" className="text-sm font-semibold">{pick(locale, "Network", "الشبكة")}</h3>
          {!network.entitled && <p className="text-sm text-muted-foreground" data-help="wifi.locked">{pick(locale, "Visitor Wi-Fi is not included in your plan, so these details cannot be saved.", "الواي فاي للزوار غير مشمول في خطتك، لذلك لا يمكن حفظ هذه التفاصيل.")}</p>}
          <div data-help="wifi.network">
            <Field id="wifi-ssid" label={pick(locale, "Network name", "اسم الشبكة")}>
              <Input id="wifi-ssid" value={network.ssid} maxLength={32} onChange={(event) => setNetwork({ ...network, ssid: event.target.value })} className="min-h-11" />
            </Field>
          </div>
          <SwitchRow checked={open} onCheckedChange={(next) => setOpen(next)} label={pick(locale, "Open network (no password)", "شبكة مفتوحة (بلا كلمة مرور)")} />
          {!open && (
            <Field id="wifi-password" label={pick(locale, "Password", "كلمة المرور")} hint={pick(locale, "8 to 63 characters.", "من 8 إلى 63 حرفًا.")}>
              <div className="flex gap-2">
                <Input id="wifi-password" type={showPassword ? "text" : "password"} autoComplete="off" value={network.password ?? ""} maxLength={63} onChange={(event) => setNetwork({ ...network, password: event.target.value })} className="min-h-11 flex-1" />
                <Button type="button" variant="outline" className="min-h-11" aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  {showPassword ? pick(locale, "Hide", "إخفاء") : pick(locale, "Show", "إظهار")}
                </Button>
              </div>
            </Field>
          )}
        </section>

        <section className="grid gap-4" aria-labelledby="wifi-visitor-heading" data-help="wifi.form">
          <h3 id="wifi-visitor-heading" className="text-sm font-semibold">{pick(locale, "Visitor form", "نموذج الزائر")}</h3>
          <div data-help="wifi.ask">
            <SwitchRow checked={form.enabled} onCheckedChange={(enabled) => setField({ enabled })} label={pick(locale, "Ask visitors for details", "طلب بيانات الزوار")} />
          </div>
          <div data-help="tour.wifi.keep">
            <Field id="wifi-retention" label={pick(locale, "Keep visitor data", "الاحتفاظ ببيانات الزوار")}
              hint={pick(locale, "Visitor details are deleted automatically after this many days.", "تُحذف بيانات الزوار تلقائيًا بعد هذا العدد من الأيام.")}
              {...(daysTyped !== null && !daysOk(form.retentionDays) ? { error: daysError(locale) } : {})}>
              <div className="flex items-center gap-2">
                <Input id="wifi-retention" inputMode="numeric" value={daysTyped ?? String(form.retentionDays)} aria-invalid={daysTyped !== null && !daysOk(form.retentionDays)}
                  onChange={(event) => { const typed = plainDigits(event.target.value); setDaysTyped(typed); setField({ retentionDays: readWhole(typed) ?? 0 }); }} className="min-h-11 w-24" />
                <span className="text-sm text-muted-foreground">{pick(locale, "days", "يوم")}</span>
              </div>
            </Field>
          </div>
          {form.fields.map((field, index) => (
            <div key={field.name} className="grid gap-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <Input aria-label={pick(locale, "Field label", "عنوان الحقل")} value={field.label} onChange={(event) => updateField(index, { label: event.target.value })} className="min-h-11 flex-1" />
                <Button type="button" variant="outline" size="touch-icon" disabled={index === 0} aria-label={pick(locale, "Move up", "تحريك لأعلى")} onClick={() => move(index, -1)}><ArrowUp aria-hidden="true" /></Button>
                <Button type="button" variant="outline" size="touch-icon" disabled={index === form.fields.length - 1} aria-label={pick(locale, "Move down", "تحريك لأسفل")} onClick={() => move(index, 1)}><ArrowDown aria-hidden="true" /></Button>
                <Button type="button" variant="ghost" size="touch-icon" aria-label={pick(locale, "Remove field", "إزالة الحقل")} onClick={() => setField({ fields: form.fields.filter((_, i) => i !== index) })}><Trash2 aria-hidden="true" /></Button>
              </div>
              <Segmented
                label={pick(locale, "Type", "النوع")}
                value={field.type}
                options={TYPES.map((type) => ({ value: type.value, label: pick(locale, type.en, type.ar) }))}
                onChange={(type) => updateField(index, { type })}
              />
              <SwitchRow
                checked={field.required}
                onCheckedChange={(required) => updateField(index, { required })}
                label={pick(locale, "Required", "مطلوب")}
              />
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={form.fields.length >= MAX_FIELDS}
            onClick={() => setField({ fields: [...form.fields, { name: `field_${crypto.randomUUID().slice(0, 8)}`, type: "text", required: false, label: "" }] })}
          >
            <Plus aria-hidden="true" />
            {pick(locale, "Add field", "إضافة حقل")}
          </Button>
        </section>
      </div>
      <EditorFooter locale={locale} error={null} failure={error ? { message: error } : null} canDelete={false} onCancel={onCancel} onDone={save} onDelete={() => undefined} />
    </>
  );
}
