// Owns the Book now picker shared by the page default (visitor-messages-editor.tsx) and each service (card-item-editor.tsx):
// where the button sends the guest, its number, email or link, an email's subject, and the message with one-tap
// placeholders, ready-made starts and a live example. Excludes storing the values (callers pass them in and out) and the
// rules (cta.ts). A service may follow the page default ("Same as page"), which keeps its choice unset.
import { Input } from "@/apps/shared/components/ui/input";
import { MAX_VISITOR_MESSAGE_LENGTH } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { pick, type Locale } from "../copy";
import type { ProfileModel, ProfileService } from "../profile-model";
import { AutoTextarea, Field, Segmented } from "./controls";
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

  const options = [
    ...(kind === "service" ? [{ value: "page" as const, label: pick(locale, "Same as page", "مثل الصفحة") }] : []),
    ...TARGETS.map((value) => ({ value, label: pick(locale, ...TARGET_NAMES[value]) })),
  ];
  const choose = (value: CtaTarget | "page") => {
    // following the page keeps the service's own message, which still applies
    if (value === "page") { onCta(withCtaPart(withCtaPart(cta, "to", undefined), "address", undefined)); return; }
    // a new target starts with an empty address, so a phone number never ends up as a link
    onCta(withCtaPart(withCtaPart(cta, "to", value), "address", value === cta?.to ? cta?.address : ""));
  };

  // Puts a placeholder where the cursor is, or at the end, and keeps the cursor after it.
  const insert = (token: string) => {
    const box = document.getElementById(messageId) as HTMLTextAreaElement | null;
    // an empty box starts from the wording it shows, with the placeholder added at its end
    const base = message || messageDefault;
    const start = message ? box?.selectionStart ?? base.length : base.length;
    const end = message ? box?.selectionEnd ?? base.length : base.length;
    const next = `${base.slice(0, start)}${token}${base.slice(end)}`.slice(0, MAX_VISITOR_MESSAGE_LENGTH);
    onMessage(next);
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const addressField = () => {
    if (following) return null;
    const id = `${idPrefix}-address`;
    const [label, hint] = to === "email"
      ? [pick(locale, "Email address", "البريد الإلكتروني"), undefined]
      : to === "link"
        ? [pick(locale, "Booking link", "رابط الحجز"), pick(locale, "A booking page or form, starting with https://.", "صفحة أو نموذج حجز يبدأ بـ https://.")]
        : [to === "whatsapp" ? pick(locale, "WhatsApp number", "رقم واتساب") : pick(locale, "Phone number", "رقم الهاتف"),
          fallback ? pick(locale, "Leave empty to use your page's number.", "اتركه فارغًا لاستخدام رقم صفحتك.") : undefined];
    return (
      <Field id={id} label={label} {...(hint ? { hint } : {})} {...(problem ? { error: problem } : {})}>
        <Input
          id={id}
          dir="ltr"
          className="h-11 text-base"
          inputMode={to === "email" ? "email" : to === "link" ? "url" : "tel"}
          autoComplete="off"
          value={cta?.address ?? ""}
          placeholder={fallback || (to === "link" ? "https://" : "")}
          onChange={(event) => onCta(withCtaPart(cta, "address", event.target.value))}
        />
      </Field>
    );
  };

  const template = message.trim() ? message : messageDefault;
  const showMessage = hasMessage(to);
  const subjectId = `${idPrefix}-subject`;

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <p className="text-sm font-medium">{pick(locale, "Book now sends the guest to", "زر الحجز يرسل العميل إلى")}</p>
        <Segmented label={pick(locale, "Book now sends the guest to", "زر الحجز يرسل العميل إلى")}
          value={following ? "page" : to} options={options} onChange={choose} />
        {following && (
          <p className="text-xs text-muted-foreground">
            {pick(locale, `Uses the page setting: ${TARGET_NAMES[pageTarget][0]}.`, `يستخدم إعداد الصفحة: ${TARGET_NAMES[pageTarget][1]}.`)}
          </p>
        )}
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
            hint={pick(locale, "Leave it empty to use the wording shown. Tap a word below to add it.", "اتركها فارغة لاستخدام النص الظاهر. اضغط كلمة بالأسفل لإضافتها.")}
            counter={{ value: message, max: MAX_VISITOR_MESSAGE_LENGTH }}>
            <AutoTextarea id={messageId} dir={dir} lang={language} rows={2} maxLength={MAX_VISITOR_MESSAGE_LENGTH}
              value={message} placeholder={messageDefault} onChange={(event) => onMessage(event.target.value)} />
          </Field>
          <div role="group" aria-label={pick(locale, "Add to the message", "أضف إلى الرسالة")} className="flex flex-wrap gap-2">
            {PLACEHOLDERS.map((item) => (
              <button key={item.token} type="button" onClick={() => insert(item.token)}
                className="min-h-11 rounded-full border px-4 text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                + {pick(locale, item.en, item.ar)}
              </button>
            ))}
          </div>
          <details className="text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">{pick(locale, "Start from a ready message", "ابدأ من رسالة جاهزة")}</summary>
            <div className="grid gap-2 pt-1">
              {STARTERS[language].map((starter) => (
                <button key={starter} type="button" dir={dir} lang={language} onClick={() => onMessage(starter)}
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
