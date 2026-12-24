// Owns the contact editors: the phone, the WhatsApp number (or "same as phone"), and for contact buttons also the directions link.
// WhatsApp is stored as a wa.me link with the Egypt country code (01x becomes 201x), so owners type local numbers. Excludes saving and validation (validation.ts).
import { useState } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { Field, Switch } from "./controls";
import type { EditorProps } from "./types";
import { whatsappPhone } from "@/workers/phase1-foundation/src/domain/profile-cta";

const WHATSAPP_PREFIX = "https://wa.me/";

/** Digits of a phone as wa.me expects them: the Egypt country code 20 in place of a leading 0. */
function internationalDigits(phone: string): string {
  return whatsappPhone(phone) ?? "";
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
  // "Same as phone" is the owner's choice, kept here; it can't be worked out from the numbers, because a separate
  // WhatsApp number starts out equal to the phone (e2e Dec 15: the switch could not be turned off).
  const [separate, setSeparate] = useState(whatsappOn && link !== whatsappLinkFor(phone));
  const [ownText, setOwnText] = useState(localNumberOf(link));
  const sameAsPhone = whatsappOn && !separate;
  const setContact = (patch: Partial<typeof model.contact>) => onChange({ ...model, contact: { ...model.contact, ...patch } });
  // An emptied box keeps the bare prefix, so the button stays on and the check asks for a number instead of hiding it.
  const typeOwn = (text: string) => { setOwnText(text); setContact({ whatsapp: whatsappLinkFor(text) || WHATSAPP_PREFIX }); };

  return (
    <div data-help="editor.fields" className="grid gap-5">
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
        <Switch label={pick(locale, "Show WhatsApp button", "إظهار زر واتساب")} checked={whatsappOn}
          onCheckedChange={(on) => { setSeparate(false); setContact({ whatsapp: on ? whatsappLinkFor(phone) || WHATSAPP_PREFIX : undefined }); }} />
      </div>
      {whatsappOn && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{pick(locale, "Same as phone", "نفس رقم الهاتف")}</span>
          <Switch label={pick(locale, "Same as phone", "نفس رقم الهاتف")} checked={sameAsPhone} onCheckedChange={(same) => {
            setSeparate(!same);
            if (same) setContact({ whatsapp: whatsappLinkFor(phone) || WHATSAPP_PREFIX }); else typeOwn("");
          }} />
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
            value={ownText}
            onChange={(event) => typeOwn(event.target.value)}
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
