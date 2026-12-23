// Owns structured owner editing for profile sections with an established content contract.
import type { ReactNode } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { QuickActionsSelect } from "@/apps/shared/quick-actions-select";
import { chooseOnsiteService, isOnsiteServiceKey } from "@/apps/shared/order-charges-service";
import { validateOrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";

type Locale = "en" | "ar";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function ownerProfileSectionValidation(kind: string, value: unknown, locale: Locale): string | null {
  if (kind === "profile-view") {
    if (!isRecord(value) || typeof value.businessName !== "string" || !Array.isArray(value.services) || !isRecord(value.contact)) {
      return locale === "en" ? "This profile is missing required name, services, or contact content." : "يفتقد الملف الاسم أو الخدمات أو بيانات الاتصال المطلوبة.";
    }
    if (value.vodafoneCash !== undefined && (!isRecord(value.vodafoneCash) || typeof value.vodafoneCash.number !== "string" || !/^01[0125][0-9]{8}$/.test(value.vodafoneCash.number))) {
      return locale === "en" ? "Enter a valid 11-digit Egyptian Vodafone Cash number." : "أدخل رقم فودافون كاش مصرياً صحيحاً من 11 رقماً.";
    }
    try { validateOrderCharges(value.orderCharges); } catch { return locale === "en" ? "Check charge values: percentages must be above 0 and at most 100; delivery fee must be positive." : "تحقق من قيم الرسوم: النسب أكبر من 0 وحتى 100، ورسوم التوصيل موجبة."; }
    return null;
  }
  if (kind === "about") {
    const about = isRecord(value) ? value : {};
    if (!text(about.heading).trim() || !text(about.body).trim()) {
      return locale === "en" ? "Add both an about heading and description." : "أدخل عنواناً ووصفاً لقسم نبذة عنا.";
    }
    return null;
  }
  if (kind === "gallery") {
    if (!Array.isArray(value)) return locale === "en" ? "Gallery content must be a list of images." : "يجب أن يكون محتوى المعرض قائمة صور.";
    if (value.some((item) => !isRecord(item) || !text(item.src).trim() || !text(item.alt).trim())) {
      return locale === "en" ? "Each gallery image needs a source and alternative text." : "تحتاج كل صورة في المعرض إلى مصدر ونص بديل.";
    }
    return null;
  }
  return locale === "en"
    ? "This section has no structured editor yet. Its content is unchanged."
    : "لا يتوفر محرر منظم لهذا القسم بعد. لم يتغير محتواه.";
}

export function updateOwnerAbout(value: unknown, field: "heading" | "body", next: string): Record<string, unknown> {
  return { ...(isRecord(value) ? value : {}), [field]: next };
}

export function updateOwnerProfileView(value: unknown, path: "businessName" | "brandName" | "about.heading" | "about.body" | "contact.phone" | "actions.directions", next: string): Record<string, unknown> {
  const profile = isRecord(value) ? value : {};
  if (path.startsWith("about.")) {
    const field = path.slice("about.".length) as "heading" | "body";
    return { ...profile, about: updateOwnerAbout(profile.about, field, next) };
  }
  if (path === "contact.phone") {
    return { ...profile, contact: { ...(isRecord(profile.contact) ? profile.contact : {}), phone: next } };
  }
  if (path === "actions.directions") {
    return { ...profile, actions: { ...(isRecord(profile.actions) ? profile.actions : {}), directions: next } };
  }
  return { ...profile, [path]: next };
}

export function updateOwnerVodafoneCash(value: unknown, number: string): Record<string, unknown> {
  const profile = isRecord(value) ? value : {};
  return { ...profile, vodafoneCash: number ? { number } : undefined };
}

export function updateOwnerGalleryImage(value: unknown[], index: number, patch: Record<string, unknown>): unknown[] {
  return value.map((item, itemIndex) => itemIndex === index && isRecord(item) ? { ...item, ...patch } : item);
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <label htmlFor={id} className="grid gap-1.5 text-sm font-medium">{label}{children}</label>;
}

export function OwnerProfileSectionEditor({
  kind,
  value,
  locale,
  onChange,
}: {
  kind: string;
  value: unknown;
  locale: Locale;
  onChange: (next: unknown) => void;
}) {
  const ar = locale === "ar";
  if (kind === "about") {
    const about = isRecord(value) ? value : {};
    return <div className="grid gap-4">
      <Field id="owner-about-heading" label={ar ? "عنوان نبذة عنا" : "About heading"}>
        <Input id="owner-about-heading" value={text(about.heading)} onChange={(event) => onChange(updateOwnerAbout(about, "heading", event.target.value))} required />
      </Field>
      <Field id="owner-about-body" label={ar ? "الوصف" : "Description"}>
        <Textarea id="owner-about-body" value={text(about.body)} onChange={(event) => onChange(updateOwnerAbout(about, "body", event.target.value))} required rows={5} />
      </Field>
      {ownerProfileSectionValidation(kind, value, locale) && <p role="alert" className="text-sm text-destructive">{ownerProfileSectionValidation(kind, value, locale)}</p>}
    </div>;
  }
  if (kind === "gallery") {
    if (!Array.isArray(value)) return <p role="alert" className="text-sm text-destructive">{ownerProfileSectionValidation(kind, value, locale)}</p>;
    const updateImage = (index: number, patch: Record<string, unknown>) => onChange(updateOwnerGalleryImage(value, index, patch));
    return <div className="grid gap-4">
      {value.map((item, index) => {
        const image = isRecord(item) ? item : {};
        return <fieldset key={index} className="grid gap-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">{ar ? `الصورة ${index + 1}` : `Image ${index + 1}`}</legend>
          <Field id={`owner-gallery-src-${index}`} label={ar ? "مصدر الصورة" : "Image source"}>
            <Input id={`owner-gallery-src-${index}`} value={text(image.src)} onChange={(event) => updateImage(index, { src: event.target.value })} required />
          </Field>
          <Field id={`owner-gallery-alt-${index}`} label={ar ? "النص البديل" : "Alternative text"}>
            <Input id={`owner-gallery-alt-${index}`} value={text(image.alt)} onChange={(event) => updateImage(index, { alt: event.target.value })} required />
          </Field>
          <Button type="button" variant="outline" className="justify-self-start" onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}>{ar ? "إزالة الصورة" : "Remove image"}</Button>
        </fieldset>;
      })}
      <Button type="button" variant="outline" className="justify-self-start" onClick={() => onChange([...value, { src: "", alt: "" }])}>{ar ? "إضافة صورة" : "Add image"}</Button>
      {ownerProfileSectionValidation(kind, value, locale) && <p role="alert" className="text-sm text-destructive">{ownerProfileSectionValidation(kind, value, locale)}</p>}
    </div>;
  }
  if (kind === "profile-view") {
    const profile = isRecord(value) ? value : {};
    const about = isRecord(profile.about) ? profile.about : {};
    const contact = isRecord(profile.contact) ? profile.contact : {};
    const actions = isRecord(profile.actions) ? profile.actions : {};
    const payments = Array.isArray(profile.payments) ? profile.payments : [];
    const vodafoneCash = isRecord(profile.vodafoneCash) ? profile.vodafoneCash : {};
    const hasVodafoneCash = payments.some((payment) => isRecord(payment) && text(payment.alt).toLowerCase() === "vodafone cash");
    const orderCharges = isRecord(profile.orderCharges) ? profile.orderCharges : {};
    const modes = [["onsite", ar ? "داخل المكان" : "On-site", ["taxPercent", ar ? "الضريبة" : "Tax", 14], ["servicePercent", ar ? "رسوم الخدمة (%)" : "Service charge (%)", 12], ["serviceFeeMinor", ar ? "رسوم خدمة ثابتة" : "Flat service fee", 1000]],["delivery", ar ? "التوصيل" : "Delivery", ["taxPercent", ar ? "الضريبة" : "Tax", 14], ["deliveryFeeMinor", ar ? "رسوم التوصيل" : "Delivery fee", undefined]], ["pickup", ar ? "الاستلام" : "Pickup", ["taxPercent", ar ? "الضريبة" : "Tax", 14]]] as const;
    const toggleCharge = (mode: string, key: string, enabled: boolean, fallback?: number) => {
      const current = isRecord(orderCharges[mode]) ? orderCharges[mode] : {};
      // On-site service is percent or flat: enabling one clears the other, since the Worker rejects both.
      let next: Record<string, unknown>;
      if (mode === "onsite" && isOnsiteServiceKey(key)) {
        next = chooseOnsiteService(current, key, enabled ? fallback : undefined);
      } else {
        next = { ...current };
        if (enabled) next[key] = fallback; else delete next[key];
      }
      const updated = { ...orderCharges, [mode]: Object.keys(next).length ? next : undefined };
      onChange({ ...profile, orderCharges: updated });
    };
    return <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{ar ? "حرر الحقول الأساسية للملف. تبقى بقية بيانات القالب محفوظة كما هي." : "Edit core profile fields. The remaining template content stays unchanged."}</p>
      <QuickActionsSelect columns={profile.quickActionsPerRow} locale={locale}
        onChange={(quickActionsPerRow) => onChange({ ...profile, quickActionsPerRow })} />
      <fieldset className="grid gap-3"><legend className="text-sm font-semibold">{ar ? "رسوم الطلب حسب النوع" : "Order charges by type"}</legend>
        {modes.map(([mode, modeLabel, ...items]) => <section key={mode} className="grid gap-2 rounded-md border p-3"><h3 className="text-sm font-medium">{modeLabel}</h3>
          {items.map(([key, label, fallback]) => { const settings = isRecord(orderCharges[mode]) ? orderCharges[mode] : {}; const enabled = typeof settings[key] === "number"; const id = `owner-charge-${mode}-${key}`; const minor = key.endsWith("Minor"); return <div key={key} className="grid gap-1 sm:grid-cols-[1fr_2fr]"><label htmlFor={`${id}-enabled`} className="flex items-center gap-2 text-sm"><input id={`${id}-enabled`} type="checkbox" checked={enabled} onChange={(event) => toggleCharge(mode, key, event.target.checked, fallback)} />{label}</label>{enabled && <label htmlFor={id} className="flex items-center gap-2"><Input id={id} type="number" min="0.01" max={minor ? 1000000 : 100} step={minor ? "0.01" : "0.01"} value={minor ? Number(settings[key]) / 100 : String(settings[key])} onChange={(event) => { const parsed = Number(event.target.value); const current = isRecord(orderCharges[mode]) ? orderCharges[mode] : {}; onChange({ ...profile, orderCharges: { ...orderCharges, [mode]: { ...current, [key]: minor ? Math.round(parsed * 100) : parsed } } }); }} />{minor ? "EGP" : "%"}</label>}</div>; })}
        </section>)}
      </fieldset>
      <Field id="owner-profile-business-name" label={ar ? "اسم النشاط" : "Business name"}>
        <Input id="owner-profile-business-name" value={text(profile.businessName)} onChange={(event) => onChange(updateOwnerProfileView(profile, "businessName", event.target.value))} required />
      </Field>
      <Field id="owner-profile-brand-name" label={ar ? "اسم العلامة" : "Brand name"}>
        <Input id="owner-profile-brand-name" value={text(profile.brandName)} onChange={(event) => onChange(updateOwnerProfileView(profile, "brandName", event.target.value))} />
      </Field>
      <Field id="owner-profile-phone" label={ar ? "رقم الهاتف" : "Phone number"}>
        <Input id="owner-profile-phone" type="tel" value={text(contact.phone)} onChange={(event) => onChange(updateOwnerProfileView(profile, "contact.phone", event.target.value))} required />
      </Field>
      {hasVodafoneCash && <Field id="owner-profile-vodafone-cash" label={ar ? "رقم محفظة فودافون كاش" : "Vodafone Cash number"}>
        <Input id="owner-profile-vodafone-cash" type="tel" inputMode="numeric" maxLength={11} value={text(vodafoneCash.number)} placeholder="01012345678" onChange={(event) => onChange(updateOwnerVodafoneCash(profile, event.target.value))} aria-describedby="owner-profile-vodafone-cash-hint" />
        <span id="owner-profile-vodafone-cash-hint" className="text-xs text-muted-foreground">{ar ? "أدخل رقم هاتف مصرياً من 11 رقماً يبدأ بـ 010 أو 011 أو 012 أو 015." : "Enter an 11-digit Egyptian mobile number starting with 010, 011, 012, or 015."}</span>
      </Field>}
      <Field id="owner-profile-directions" label={ar ? "رابط الاتجاهات" : "Directions link"}>
        <Input id="owner-profile-directions" type="url" value={text(actions.directions)} onChange={(event) => onChange(updateOwnerProfileView(profile, "actions.directions", event.target.value))} />
      </Field>
      <Field id="owner-profile-about-heading" label={ar ? "عنوان نبذة عنا" : "About heading"}>
        <Input id="owner-profile-about-heading" value={text(about.heading)} onChange={(event) => onChange(updateOwnerProfileView(profile, "about.heading", event.target.value))} />
      </Field>
      <Field id="owner-profile-about-body" label={ar ? "وصف نبذة عنا" : "About description"}>
        <Textarea id="owner-profile-about-body" value={text(about.body)} onChange={(event) => onChange(updateOwnerProfileView(profile, "about.body", event.target.value))} rows={5} />
      </Field>
      {ownerProfileSectionValidation(kind, value, locale) && <p role="alert" className="text-sm text-destructive">{ownerProfileSectionValidation(kind, value, locale)}</p>}
    </div>;
  }
  return <p role="status" className="text-sm text-muted-foreground">{ownerProfileSectionValidation(kind, value, locale)}</p>;
}
