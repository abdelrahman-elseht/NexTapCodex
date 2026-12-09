// Owns the contact editors: the phone, the WhatsApp number (or "same as phone"), and for contact buttons also the directions link.
// WhatsApp is stored as a wa.me link with the Egypt country code (01x becomes 201x), so owners type local numbers. Excludes saving and validation (validation.ts).
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { Field, Switch } from "./controls";
import type { EditorProps } from "./types";

const WHATSAPP_PREFIX = "https://wa.me/";

/** Digits of a phone as wa.me expects them: the Egypt country code 20 in place of a leading 0. */
function internationalDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("0") ? `20${digits.slice(1)}` : digits;
}

export function whatsappLinkFor(phone: string): string {
  const digits = internationalDigits(phone);
  return digits ? `${WHATSAPP_PREFIX}${digits}` : "";
}

/** The local form of a stored link, so the field shows 01x and not 201x. */
function localNumberOf(link: string): string {
  const digits = link.replace(WHATSAPP_PREFIX, "");
  return digits.startsWith("20") ? `0${digits.slice(2)}` : digits;
}

export function ContactEditor({ ctx, model, section, onChange, onFieldTouched }: EditorProps & { section: "add-contact" | "contact-actions" }) {
  const { locale } = ctx;
  const phone = model.contact.phone;
  const link = model.contact.whatsapp ?? "";
  const whatsappOn = link !== "";
  const sameAsPhone = whatsappOn && link === whatsappLinkFor(phone);
  const setContact = (patch: Partial<typeof model.contact>) => onChange({ ...model, contact: { ...model.contact, ...patch } });

  return (
    <div className="grid gap-5">
      <Field id="contact-phone" label={pick(locale, "Phone number", "رقم الهاتف")} hint={pick(locale, "Egyptian mobile, for example 01012345678.", "موبايل مصري، مثل 01012345678.")}>
        <Input
          id="contact-phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          className="h-11 text-base"
          value={phone}
          onChange={(event) => setContact({ phone: event.target.value, ...(sameAsPhone ? { whatsapp: whatsappLinkFor(event.target.value) } : {}) })}
          onBlur={onFieldTouched}
        />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{pick(locale, "Show WhatsApp button", "إظهار زر واتساب")}</span>
        <Switch label={pick(locale, "Show WhatsApp button", "إظهار زر واتساب")} checked={whatsappOn} onCheckedChange={(on) => setContact({ whatsapp: on ? whatsappLinkFor(phone) : undefined })} />
      </div>
      {whatsappOn && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{pick(locale, "Same as phone", "نفس رقم الهاتف")}</span>
          <Switch label={pick(locale, "Same as phone", "نفس رقم الهاتف")} checked={sameAsPhone} onCheckedChange={(same) => setContact({ whatsapp: same ? whatsappLinkFor(phone) : link })} />
        </div>
      )}
      {whatsappOn && !sameAsPhone && (
        <Field id="contact-whatsapp" label={pick(locale, "WhatsApp number", "رقم واتساب")} hint={pick(locale, "Egyptian mobile, for example 01012345678.", "موبايل مصري، مثل 01012345678.")}>
          <Input
            id="contact-whatsapp"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            dir="ltr"
            className="h-11 text-base"
            value={localNumberOf(link)}
            onChange={(event) => setContact({ whatsapp: whatsappLinkFor(event.target.value) })}
            onBlur={onFieldTouched}
          />
        </Field>
      )}
      {section === "contact-actions" && (
        <Field id="contact-directions" label={pick(locale, "Directions link", "رابط الاتجاهات")} hint={pick(locale, "Paste a Google Maps link to your place.", "الصق رابط خرائط Google لمكانك.")}>
          <Input
            id="contact-directions"
            type="url"
            inputMode="url"
            dir="ltr"
            autoComplete="off"
            className="h-11 text-base"
            value={model.actions.directions}
            onChange={(event) => onChange({ ...model, actions: { ...model.actions, directions: event.target.value } })}
          />
        </Field>
      )}
      {section === "contact-actions" && (
        <Field id="contact-reviews" label={pick(locale, "Reviews link", "رابط التقييمات")} hint={pick(locale, "Paste your Google reviews link. The Reviews button appears only when this is set.", "الصق رابط تقييمات Google. يظهر زر التقييمات عند إدخال الرابط فقط.")}>
          <Input
            id="contact-reviews"
            type="url"
            inputMode="url"
            dir="ltr"
            autoComplete="off"
            className="h-11 text-base"
            value={model.actions.reviews ?? ""}
            onChange={(event) => onChange({ ...model, actions: { ...model.actions, reviews: event.target.value } })}
          />
        </Field>
      )}
    </div>
  );
}
