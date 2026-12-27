// Owns the fields of one service card: photo, name, price and short description, and behind two closed rows the back of
// the card (up to three points) and the button on it (its words and where it sends the guest, cta-fields.tsx).
// Excludes add, move, remove and saving (../lists/) and the field rules (validation.ts). Top picks are the catalog offers (offers-editor.tsx).
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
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
import { MAX_CTA_LABEL_LENGTH, TARGET_NAMES, actionLabelProblem, withCtaPart, type ProfileCta } from "./cta";
import { labelDefault } from "./page-labels";
import type { EditorProps } from "./types";

/** A closed part of the card: its name and what it holds now. */
function FoldRow({ title, value, help, onPress }: { title: string; value: string; help: string; onPress: () => void }) {
  return (
    <button type="button" data-help={help} onClick={onPress} className="flex min-h-14 w-full items-center gap-2 border-b py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="shrink-0 text-sm font-semibold">{title}</span>
      <span className="ms-auto min-w-0 truncate text-sm text-muted-foreground">{value}</span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
    </button>
  );
}

export function CardItemEditor({ section, ctx, model, index, onChange, part = null, onPart }: EditorProps & { section: "services" }) {
  const { locale } = ctx;
  const item: ProfileService | undefined = index === null ? undefined : model.services[index];
  const [priceText, setPriceText] = useState(() => cardPriceAmount(item?.price));
  // Only a typed price is checked: a card saved long ago may hold words ("From 50"), which stay as they are.
  const [priceTyped, setPriceTyped] = useState(false);
  const currency = pageCurrency(model);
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
  const target = cta?.to ?? (model.bookNow as ProfileCta | undefined)?.to ?? "whatsapp";

  if (part === "back") {
    return (
      <div className="grid gap-4">
        <p className="border-b pb-2 text-base font-semibold">{pick(locale, "Back of the card", "خلف البطاقة")}</p>
        {points.map((point, position) => (
          <Field key={position} id={`card-service-point-${position + 1}`} label={pick(locale, `Point ${position + 1}`, `النقطة ${position + 1}`)}
            counter={{ value: point, max: TEXT_LIMITS.serviceBullet.max }}>
            <Input id={`card-service-point-${position + 1}`} dir="auto" className="h-11 text-base" value={point} onChange={(event) => setPoint(position, event.target.value)} />
          </Field>
        ))}
      </div>
    );
  }
  if (part === "button") {
    return (
      <div className="grid gap-4">
        <p className="border-b pb-2 text-base font-semibold">{pick(locale, "Button on the card", "زر البطاقة")}</p>
        <Field id="card-service-button" label={pick(locale, "Words on the button", "الكلام المكتوب على الزر")}
          counter={{ value: service.actionLabel ?? "", max: MAX_CTA_LABEL_LENGTH }} {...(labelProblem ? { error: labelProblem } : {})}>
          <Input id="card-service-button" dir={language === "ar" ? "rtl" : "ltr"} lang={language} className="h-11 text-base" autoComplete="off"
            value={service.actionLabel ?? ""} placeholder={pageButton} onChange={(event) => patch({ actionLabel: event.target.value || undefined })} />
        </Field>
        <CtaFields locale={locale} model={model} kind="service" idPrefix="card-service-cta"
          cta={cta} onCta={(next) => patch({ cta: next })}
          message={cta?.message ?? ""} onMessage={(text) => patch({ cta: withCtaPart(cta, "message", text) })}
          messageDefault={pageMessage} sample={service} />
      </div>
    );
  }

  const filled = points.filter((point) => point.trim()).length;
  const counted = locale === "en" ? (filled === 1 ? "1 point" : `${filled} points`) : filled === 1 ? "نقطة واحدة" : filled === 2 ? "نقطتان" : `${filled} نقاط`;
  return (
    <div className="grid gap-4">
      <PhotoPicker
        ctx={ctx}
        slot="service"
        look="tile"
        caption
        label={pick(locale, "Photo", "الصورة")}
        image={item.image}
        alt={photoAlt}
        onChange={(image) => patch({ image })}
        beside={<>
          <Field id="card-services-name" label={pick(locale, "Name", "الاسم")} counter={{ value: service.title, max: TEXT_LIMITS.serviceTitle.max }}>
            <Input id="card-services-name" dir="auto" className="h-11 text-base" value={service.title} autoComplete="off"
              onChange={(event) => patch({ title: event.target.value, image: { ...item.image, alt: event.target.value.trim() || photoAlt } })} />
          </Field>
          <Field id="card-price" label={pick(locale, "Price", "السعر")} {...(priceError ? { error: priceError } : {})}>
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
        </>}
      />
      <Field id="card-description" label={pick(locale, "Short description (optional)", "وصف قصير (اختياري)")} counter={{ value: item.description, max: TEXT_LIMITS.serviceDescription.max }}>
        <AutoTextarea id="card-description" dir="auto" rows={2} value={item.description} onChange={(event) => patch({ description: event.target.value })} />
      </Field>
      <div className="grid">
        <FoldRow help="card.back" title={pick(locale, "Back of the card", "خلف البطاقة")} value={filled ? counted : pick(locale, "No points", "بدون نقاط")} onPress={() => onPart?.("back")} />
        <FoldRow help="card.button" title={pick(locale, "Button on the card", "زر البطاقة")} value={`${service.actionLabel?.trim() || pageButton} · ${pick(locale, ...TARGET_NAMES[target])}`} onPress={() => onPart?.("button")} />
      </div>
    </div>
  );
}
