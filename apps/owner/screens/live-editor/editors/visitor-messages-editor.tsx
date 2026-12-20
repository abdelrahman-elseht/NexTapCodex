// Owns the Button messages editor: where the services' Book now button sends guests by default (WhatsApp, call, SMS, email or
// a link) with its message (cta-fields.tsx), and the owner's wording of each part of the WhatsApp order message, in the
// page's language, with the page's default shown in each empty box and a live example of both messages.
// Excludes saving (the screen commits the profile model on Done) and the part list and example (visitor-messages.ts).
import { Input } from "@/apps/shared/components/ui/input";
import { MAX_VISITOR_MESSAGE_LENGTH, type VisitorMessageKey, type VisitorMessages } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { SITE_MESSAGE_DEFAULTS } from "@/workers/phase1-foundation/src/profile-ui/site/site-messages";
import { businessTypeBookNowMessage } from "@/workers/phase1-foundation/src/domain/business-type-wording";
import { pick } from "../copy";
import type { ProfileModel } from "../profile-model";
import { AutoTextarea, Field } from "./controls";
import type { EditorProps } from "./types";
import { currencyLabel, pageCurrency } from "./currency";
import { ORDER_PARTS, exampleOrder, withPart, wordsFor, type MessagePart } from "./visitor-messages";
import { CtaFields } from "./cta-fields";
import type { ProfileCta } from "./cta";
import { HelpInline } from "../../../help/help-inline";

export function VisitorMessagesEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const language = model.language;
  const dir = language === "ar" ? "rtl" : "ltr";
  const stored = model.visitorMessages as VisitorMessages | undefined;
  const words = wordsFor(language, stored);

  const set = (key: VisitorMessageKey, text: string) => onChange({ ...model, visitorMessages: withPart(stored, key, text) } as ProfileModel);
  const setBookNow = (next: ProfileCta | undefined) => {
    const out: ProfileModel = { ...model, bookNow: next };
    if (!next) delete out.bookNow;
    onChange(out);
  };

  const field = (part: MessagePart) => {
    const id = `visitor-message-${part.key}`;
    const shared = {
      id,
      dir,
      lang: language,
      maxLength: MAX_VISITOR_MESSAGE_LENGTH,
      value: stored?.[part.key] ?? "",
      placeholder: SITE_MESSAGE_DEFAULTS[language][part.key],
    };
    return (
      <Field key={part.key} id={id} label={pick(locale, part.en, part.ar)}>
        {part.long
          ? <AutoTextarea {...shared} rows={2} onChange={(event) => set(part.key, event.target.value)} />
          : <Input {...shared} className="h-11 text-base" onChange={(event) => set(part.key, event.target.value)} />}
      </Field>
    );
  };

  const example = (title: string, text: string) => (
    <div className="grid gap-1 rounded-lg bg-muted p-3 text-sm" aria-live="polite">
      <p className="font-medium">{title}</p>
      <p dir={dir} lang={language} className="whitespace-pre-wrap break-words">{text}</p>
    </div>
  );

  return (
    <div className="grid gap-5">
      <HelpInline topic="whatsapp-messages" locale={locale} />
      <p className="text-sm text-muted-foreground">
        {pick(locale, "Leave a box empty to use the wording shown in it.", "اترك الخانة فارغة لاستخدام النص الظاهر فيها.")}
      </p>
      <section className="grid gap-4" aria-labelledby="visitor-messages-book">
        <h3 id="visitor-messages-book" className="text-sm font-semibold">{pick(locale, "Book now on services", "زر الحجز في الخدمات")}</h3>
        <p className="text-sm text-muted-foreground">
          {pick(locale, "Each service can change this in its own card.", "يمكن لكل خدمة تغيير ذلك من بطاقتها.")}
        </p>
        <CtaFields locale={locale} model={model} kind="page" idPrefix="book-now"
          cta={model.bookNow as ProfileCta | undefined} onCta={setBookNow}
          message={stored?.bookNow ?? ""} onMessage={(text) => set("bookNow", text)}
          messageDefault={businessTypeBookNowMessage(ctx.presetId, language) ?? SITE_MESSAGE_DEFAULTS[language].bookNow} sample={model.services[0]} />
      </section>
      <section className="grid gap-4" aria-labelledby="visitor-messages-order">
        <h3 id="visitor-messages-order" className="text-sm font-semibold">{pick(locale, "WhatsApp order from the cart", "طلب واتساب من السلة")}</h3>
        {ORDER_PARTS.map(field)}
        {example(pick(locale, "Example: a delivery order", "مثال: طلب توصيل"), exampleOrder(language, words, "1024", currencyLabel(pageCurrency(model), language)))}
      </section>
    </div>
  );
}
