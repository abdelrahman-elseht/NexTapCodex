// Owns the Book now picker shared by the page default (visitor-messages-editor.tsx) and each service (card-item-editor.tsx):
// where the button sends the guest, "Use your page's number" or another one, an email address or link, an email's subject,
// and the message, which starts filled with the ready words, with one-tap placeholders, ready-made starts and a live
// example. Excludes storing the values (callers pass them in and out) and the rules (cta.ts). A service may follow the
// page default ("your other cards"), which keeps its choice unset; a message left as the ready words is not stored.
import { useRef, useState } from "react";
import { plainBox } from "@/apps/owner/number-text";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { MAX_VISITOR_MESSAGE_LENGTH } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { pick, type Locale } from "../copy";
import type { ProfileModel, ProfileService } from "../profile-model";
import { AutoTextarea, Field, Segmented, SwitchRow } from "./controls";
import {
  MAX_CTA_SUBJECT_LENGTH, PLACEHOLDERS, STARTERS, TARGET_NAMES, ctaProblem, exampleMessage, fallbackAddress, hasMessage,
  withCtaPart, type CtaTarget, type ProfileCta,
} from "./cta";

type Props = {
  locale: Locale;
  model: ProfileModel;
  /** "page" for the page default, or the service's own choice. */
  kind: "page" | "service";
  cta: ProfileCta | undefined;
  onCta: (next: ProfileCta | undefined) => void;
  /** The message as stored (empty: the placeholder text is used). */
  message: string;
  onMessage: (text: string) => void;
  /** What an empty message box uses. */
  messageDefault: string;
  /** The service the example uses. */
  sample: ProfileService | undefined;
  idPrefix: string;
};

const TARGETS: CtaTarget[] = ["whatsapp", "call", "sms", "email", "link"];

export function CtaFields({ locale, model, kind, cta, onCta, message, onMessage, messageDefault, sample, idPrefix }: Props) {
  const language = model.language;
  const dir = language === "ar" ? "rtl" : "ltr";
  const page = model.bookNow as ProfileCta | undefined;
  const pageTarget: CtaTarget = page?.to ?? "whatsapp";
  const following = kind === "service" && !cta?.to;
  const to: CtaTarget = cta?.to ?? pageTarget;
  const problem = following ? null : ctaProblem({ ...cta, to }, locale);
  const fallback = fallbackAddress(model, to, kind === "service" ? page : undefined);
  const messageId = `${idPrefix}-message`;

  const options = TARGETS.map((value) => ({ value, label: pick(locale, ...TARGET_NAMES[value]) }));
  // The number switch: on uses the page's number and stores none, so a later change to it follows. A page with no number
  // has nothing to use, so the box is open.
  const [another, setAnother] = useState(() => Boolean(cta?.address?.trim()));
  const usesPage = !another && Boolean(fallback);
  const choose = (value: CtaTarget) => {
    if (value === to && !following) return;
    // a new target starts with an empty address, so a phone number never ends up as a link
    setAnother(false);
    onCta(withCtaPart(withCtaPart(cta, "to", value), "address", value === cta?.to ? cta?.address : ""));
  };
  const follow = () => {
    setAnother(false);
    // following the page keeps the service's own message, which still applies
    onCta(withCtaPart(withCtaPart(cta, "to", undefined), "address", undefined));
  };

  // The message box starts filled with the ready words; only words of the owner's own are stored.
  const [typed, setTyped] = useState<string | null>(null);
  const shownMessage = typed ?? (message || messageDefault);
  const write = (text: string) => { setTyped(text); onMessage(text === messageDefault ? "" : text); };
  const replace = (text: string) => { setTyped(null); onMessage(text); };
  const boxUsed = useRef(false);

  // Puts a placeholder where the cursor is, or at the end, and keeps the cursor after it.
  const insert = (token: string) => {
    const box = document.getElementById(messageId) as HTMLTextAreaElement | null;
    const base = shownMessage;
    const start = boxUsed.current ? box?.selectionStart ?? base.length : base.length;
    const end = boxUsed.current ? box?.selectionEnd ?? base.length : base.length;
    replace(`${base.slice(0, start)}${token}${base.slice(end)}`.slice(0, MAX_VISITOR_MESSAGE_LENGTH));
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const addressField = () => {
    const id = `${idPrefix}-address`;
    if (to === "email" || to === "link") {
      if (following) return null;
      const [label, hint] = to === "email"
        ? [pick(locale, "Email address", "البريد الإلكتروني"), undefined]
        : [pick(locale, "Booking link", "رابط الحجز"), pick(locale, "A booking page or form, starting with https://.", "صفحة أو نموذج حجز يبدأ بـ https://.")];
      return (
        <Field id={id} label={label} {...(hint ? { hint } : {})} {...(problem ? { error: problem } : {})}>
          <Input id={id} data-help="tour.cta.number" dir="ltr" className="h-11 text-base" inputMode={to === "email" ? "email" : "url"} autoComplete="off"
            value={cta?.address ?? ""} placeholder={to === "link" ? "https://" : ""} onChange={(event) => onCta(withCtaPart(cta, "address", event.target.value))} />
        </Field>
      );
    }
    return (
      <>
        {fallback && (
          <SwitchRow label={pick(locale, "Use your page's number", "استخدم رقم صفحتك")} checked={usesPage}
            onCheckedChange={(on) => { setAnother(!on); if (on) onCta(withCtaPart(cta, "address", undefined)); }} />
        )}
        <Field id={id} label={to === "whatsapp" ? pick(locale, "WhatsApp number", "رقم واتساب") : pick(locale, "Phone number", "رقم الهاتف")}
          {...(problem && !usesPage ? { error: problem } : {})}
          {...(!usesPage && !cta?.address?.trim() ? { hint: fallback ? pick(locale, "Left empty, your page's number is used.", "إذا تركته فارغًا يُستخدم رقم صفحتك.")
            : pick(locale, "Your page has no number yet. Type one here.", "لا يوجد رقم في صفحتك بعد. اكتبه هنا.") } : {})}>
          <Input id={id} data-help="tour.cta.number" dir="ltr" className="h-11 text-base rtl:text-right" inputMode="tel" autoComplete="off" disabled={usesPage}
            value={usesPage ? fallback : cta?.address ?? ""}
            // A number of the card's own goes with its own target, so it is checked as that kind of number.
            onChange={(event) => onCta(withCtaPart(withCtaPart(cta, "to", to), "address", plainBox(event.currentTarget)))} />
        </Field>
      </>
    );
  };

  const template = shownMessage.trim() ? shownMessage : messageDefault;
  const showMessage = hasMessage(to);
  const subjectId = `${idPrefix}-subject`;

  return (
    <div className="grid gap-4">
      <div data-help="tour.cta.to" className="grid gap-1.5">
        <p className="text-sm font-medium">{pick(locale, "It opens", "يفتح")}</p>
        <Segmented label={pick(locale, "It opens", "يفتح")} value={to} options={options} onChange={choose} />
        {kind === "service" && (following ? (
          <p className="text-xs text-muted-foreground">{pick(locale, "The same as your other cards.", "نفس اختيار باقي البطاقات.")}</p>
        ) : (
          <Button type="button" variant="link" className="min-h-11 justify-self-start px-0 font-semibold text-foreground underline" onClick={follow}>
            {pick(locale, "Use the same as your other cards", "استخدم نفس اختيار باقي البطاقات")}
          </Button>
        ))}
      </div>
      {addressField()}
      {!following && to === "email" && (
        <Field id={subjectId} label={pick(locale, "Email subject", "عنوان البريد")} counter={{ value: cta?.subject ?? "", max: MAX_CTA_SUBJECT_LENGTH }}
          hint={pick(locale, "The same placeholders work here.", "يمكنك استخدام نفس الخانات هنا.")}>
          <Input id={subjectId} dir={dir} lang={language} className="h-11 text-base" value={cta?.subject ?? ""}
            placeholder={pick(language, "Booking: {service}", "حجز: {service}")}
            onChange={(event) => onCta(withCtaPart(cta, "subject", event.target.value))} />
        </Field>
      )}
      {showMessage ? (
        <div className="grid gap-3">
          <Field id={messageId} label={pick(locale, "Message", "الرسالة")}
            hint={pick(locale, "Tap a word below to add it.", "اضغط كلمة بالأسفل لإضافتها.")}
            counter={{ value: shownMessage, max: MAX_VISITOR_MESSAGE_LENGTH }}>
            <AutoTextarea id={messageId} data-help="tour.cta.message" dir={dir} lang={language} rows={2} maxLength={MAX_VISITOR_MESSAGE_LENGTH}
              value={shownMessage} onChange={(event) => write(event.target.value)}
              onFocus={() => { boxUsed.current = true; }} onBlur={() => setTyped(null)} />
          </Field>
          <div role="group" data-help="tour.cta.insert" aria-label={pick(locale, "Add to the message", "أضف إلى الرسالة")} className="flex flex-wrap gap-2">
            {PLACEHOLDERS.map((item) => (
              <button key={item.token} type="button" onClick={() => insert(item.token)}
                className="min-h-11 rounded-full border px-4 text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                + {pick(locale, item.en, item.ar)}
              </button>
            ))}
          </div>
          {message && (
            <Button type="button" variant="link" className="min-h-11 justify-self-start px-0 font-semibold text-foreground underline" onClick={() => replace("")}>
              {pick(locale, "Use the first words again", "ارجع للكلام الأول")}
            </Button>
          )}
          <details className="text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">{pick(locale, "Start from a ready message", "ابدأ من رسالة جاهزة")}</summary>
            <div className="grid gap-2 pt-1">
              {STARTERS[language].map((starter) => (
                <button key={starter} type="button" dir={dir} lang={language} onClick={() => replace(starter)}
                  className="min-h-11 rounded-lg border px-3 py-2 text-start outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                  {starter}
                </button>
              ))}
            </div>
          </details>
          <div className="grid gap-1 rounded-lg bg-muted p-3 text-sm" aria-live="polite">
            <p className="font-medium">{pick(locale, "The guest's message", "رسالة العميل")}</p>
            {to === "email" && (
              <p dir={dir} lang={language} className="break-words text-muted-foreground">
                {exampleMessage(model, cta?.subject?.trim() || page?.subject?.trim() || "", sample) || pick(locale, "(no subject)", "(بدون عنوان)")}
              </p>
            )}
            <p dir={dir} lang={language} className="whitespace-pre-wrap break-words">{exampleMessage(model, template, sample)}</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {to === "call"
            ? pick(locale, "The guest's phone opens a call. No message is sent.", "يفتح هاتف العميل مكالمة، ولا تُرسل رسالة.")
            : pick(locale, "The link opens in a new tab. No message is sent.", "يفتح الرابط في نافذة جديدة، ولا تُرسل رسالة.")}
        </p>
      )}
    </div>
  );
}
