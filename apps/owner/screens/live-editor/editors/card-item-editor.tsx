// Owns the card editor for service items: photo, name, price, optional description, the back of the card (title and bullet
// points) and the card's own Book now button (its text and where it sends the guest, cta-fields.tsx).
// Excludes add and delete (the dialog footer owns them) and the field rules (validation.ts). Top picks are the catalog offers (offers-editor.tsx).
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { pick } from "../copy";
import { replaceItem } from "../model-updates";
import type { ProfileService } from "../profile-model";
import { TEXT_LIMITS, MAX_SERVICE_BULLETS } from "../text-limits";
import { AutoTextarea, Field } from "./controls";
import { cardPrice, cardPriceAmount, pageCurrency } from "./currency";
import { plainDigits, priceProblem } from "@/apps/owner/number-text";
import { PhotoPicker } from "./photo-picker";
import { SITE_MESSAGE_DEFAULTS } from "@/workers/phase1-foundation/src/profile-ui/site/site-messages";
import { businessTypeBookNowMessage } from "@/workers/phase1-foundation/src/domain/business-type-wording";
import { CtaFields } from "./cta-fields";
import { MAX_CTA_LABEL_LENGTH, actionLabelProblem, withCtaPart, type ProfileCta } from "./cta";
import { labelDefault } from "./page-labels";
import type { EditorProps } from "./types";


export function CardItemEditor({ section, ctx, model, index, onChange }: EditorProps & { section: "services" }) {
  const { locale } = ctx;
  const item: ProfileService | undefined = index === null ? undefined : model.services[index];
  const [priceText, setPriceText] = useState(() => cardPriceAmount(item?.price));
  // Only a typed price is checked: a card saved long ago may hold words ("From 50"), which stay as they are.
  const [priceTyped, setPriceTyped] = useState(false);
  const currency = pageCurrency(model);
  const [showDescription, setShowDescription] = useState(() => Boolean(item?.description));
  const [showBack, setShowBack] = useState(() => Boolean(item?.detail || item?.points?.length));
  const [showButton, setShowButton] = useState(() => Boolean(item?.actionLabel || item?.cta));
  if (index === null || !item) return null;

  const service = item;
  const name = service.title;
  const patch = (next: Record<string, unknown>) => onChange(replaceItem(model, section, index, { ...item, ...next }));
  const photoAlt = name.trim() || pick(locale, "Card photo", "صورة البطاقة");
  const points = Array.from({ length: MAX_SERVICE_BULLETS }, (_, position) => service.points?.[position] ?? "");
  const setPoint = (position: number, value: string) => {
    const next = [...points];
    next[position] = value;
    while (next.length && !next[next.length - 1]) next.pop();
    patch({ points: next });
  };
  const language = model.language;
  const cta = service.cta as ProfileCta | undefined;
  const pageMessage = (model.visitorMessages as { bookNow?: string } | undefined)?.bookNow?.trim() || businessTypeBookNowMessage(ctx.presetId, language) || SITE_MESSAGE_DEFAULTS[language].bookNow;
  const pageButton = (model.labels as { bookNow?: string } | undefined)?.bookNow?.trim() || labelDefault("bookNow", language, ctx.presetId);
  const labelProblem = actionLabelProblem(service.actionLabel, locale);
  const priceError = priceTyped ? priceProblem(priceText, locale) : null;

  return (
    <div data-help="editor.fields" className="grid gap-5">
      <PhotoPicker
        ctx={ctx}
        slot="service"
        label={pick(locale, "Photo", "الصورة")}
        image={item.image}
        alt={photoAlt}
        onChange={(image) => patch({ image })}
      />
      <Field id="card-services-name" label={pick(locale, "Name", "الاسم")} counter={{ value: service.title, max: TEXT_LIMITS.serviceTitle.max }}>
        <Input
          id="card-services-name"
          className="h-11 text-base"
          value={service.title}
          autoComplete="off"
          onChange={(event) => patch({ title: event.target.value, image: { ...item.image, alt: event.target.value.trim() || photoAlt } })}
        />
      </Field>
      <Field
        id="card-price"
        label={pick(locale, "Price", "السعر")}
        hint={pick(locale, "Numbers only. Currency is added for you.", "أرقام فقط. تتم إضافة العملة تلقائياً.")}
        {...(priceError ? { error: priceError } : {})}
      >
        <div className="relative">
          <Input
            id="card-price"
            inputMode="decimal"
            autoComplete="off"
            className="h-11 text-base ps-3 pe-16"
            value={priceText}
            aria-invalid={Boolean(priceError)}
            onChange={(event) => {
              const typed = plainDigits(event.target.value);
              setPriceText(typed);
              setPriceTyped(true);
              // Words in the box change nothing: Done stops there instead of storing "no price".
              if (!priceProblem(typed, locale)) patch({ price: cardPrice(typed, currency) });
            }}
          />
          <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-muted-foreground">{currency}</span>
        </div>
      </Field>
      <div className="grid gap-2">
        <button
          type="button"
          aria-expanded={showDescription}
          onClick={() => setShowDescription((value) => !value)}
          className="flex min-h-11 items-center justify-between rounded-lg text-start text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {pick(locale, "Short description (optional)", "وصف قصير (اختياري)")}
          <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", showDescription && "rotate-180")} />
        </button>
        {showDescription && (
          <Field
            id="card-description"
            label={pick(locale, "Short description", "وصف قصير")}
            counter={{ value: item.description, max: TEXT_LIMITS.serviceDescription.max }}
          >
            <AutoTextarea
              id="card-description"
              rows={2}
              value={item.description}
              onChange={(event) => patch({ description: event.target.value })}
            />
          </Field>
        )}
      </div>
      <div className="grid gap-2">
        <button
          type="button"
          aria-expanded={showBack}
          onClick={() => setShowBack((value) => !value)}
          className="flex min-h-11 items-center justify-between rounded-lg text-start text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {pick(locale, "Back of the card (optional)", "خلف البطاقة (اختياري)")}
          <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", showBack && "rotate-180")} />
        </button>
        {showBack && (
          <div className="grid gap-5">
            <Field id="card-service-back-title" label={pick(locale, "Back title", "عنوان الخلف")} counter={{ value: service.detail ?? "", max: TEXT_LIMITS.serviceBackTitle.max }}>
              <Input
                id="card-service-back-title"
                className="h-11 text-base"
                value={service.detail ?? ""}
                onChange={(event) => patch({ detail: event.target.value })}
              />
            </Field>
            {points.map((point, position) => (
              <Field
                key={position}
                id={`card-service-point-${position + 1}`}
                label={pick(locale, `Point ${position + 1}`, `النقطة ${position + 1}`)}
                counter={{ value: point, max: TEXT_LIMITS.serviceBullet.max }}
              >
                <Input
                  id={`card-service-point-${position + 1}`}
                  className="h-11 text-base"
                  value={point}
                  onChange={(event) => setPoint(position, event.target.value)}
                />
              </Field>
            ))}
          </div>
        )}
      </div>
      <div className="grid gap-2">
        <button
          type="button"
          aria-expanded={showButton}
          onClick={() => setShowButton((value) => !value)}
          className="flex min-h-11 items-center justify-between rounded-lg text-start text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {pick(locale, "Book now button (optional)", "زر الحجز (اختياري)")}
          <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", showButton && "rotate-180")} />
        </button>
        {showButton && (
          <div className="grid gap-5">
            <Field id="card-service-button" label={pick(locale, "Button text", "نص الزر")}
              counter={{ value: service.actionLabel ?? "", max: MAX_CTA_LABEL_LENGTH }} {...(labelProblem ? { error: labelProblem } : {})}>
              <Input
                id="card-service-button"
                dir={language === "ar" ? "rtl" : "ltr"}
                lang={language}
                className="h-11 text-base"
                autoComplete="off"
                value={service.actionLabel ?? ""}
                placeholder={pageButton}
                onChange={(event) => patch({ actionLabel: event.target.value || undefined })}
              />
            </Field>
            <CtaFields locale={locale} model={model} kind="service" idPrefix="card-service-cta"
              cta={cta} onCta={(next) => patch({ cta: next })}
              message={cta?.message ?? ""} onMessage={(text) => patch({ cta: withCtaPart(cta, "message", text) })}
              messageDefault={pageMessage} sample={service} />
          </div>
        )}
      </div>
    </div>
  );
}
