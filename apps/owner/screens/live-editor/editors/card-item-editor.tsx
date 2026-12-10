// Owns the card editor for service and top-pick items: photo, name, price, optional description, and for services the back of the card (title and bullet points).
// Excludes add and delete (the dialog footer owns them) and the field rules (validation.ts). Top pick names use a second line field joined with a line break.
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { pick } from "../copy";
import { replaceItem } from "../model-updates";
import type { ProfileProduct, ProfileService } from "../profile-model";
import { TEXT_LIMITS, MAX_SERVICE_BULLETS } from "../text-limits";
import { AutoTextarea, Field } from "./controls";
import { PhotoPicker } from "./photo-picker";
import type { EditorProps } from "./types";

const CURRENCY = "EGP";

/** "60.00 EGP" to "60" for the numeric price input. */
function numericText(price: string | undefined): string {
  return (price ?? "").replace(new RegExp(` ${CURRENCY}$`), "");
}

function toStoredPrice(raw: string): string {
  const amount = Number(raw);
  return raw && Number.isFinite(amount) ? `${amount.toFixed(2)} ${CURRENCY}` : "";
}

export function CardItemEditor({ section, ctx, model, index, onChange }: EditorProps & { section: "services" | "top-picks" }) {
  const { locale } = ctx;
  const isService = section === "services";
  const item = index === null ? undefined : isService ? model.services[index] : model.topPicks[index];
  const [priceText, setPriceText] = useState(() => numericText(item?.price));
  const [showDescription, setShowDescription] = useState(() => Boolean(item?.description));
  const [showBack, setShowBack] = useState(() => Boolean((item as ProfileService | undefined)?.detail || (item as ProfileService | undefined)?.points?.length));
  if (index === null || !item) return null;

  const service = item as ProfileService;
  const product = item as ProfileProduct;
  const lines = (product.name ?? "").split("\n");
  const name = isService ? service.title : product.name;
  const patch = (next: Record<string, unknown>) => onChange(replaceItem(model, section, index, { ...item, ...next }));
  const photoAlt = name.trim() || pick(locale, "Card photo", "صورة البطاقة");
  const points = Array.from({ length: MAX_SERVICE_BULLETS }, (_, position) => service.points?.[position] ?? "");
  const setPoint = (position: number, value: string) => {
    const next = [...points];
    next[position] = value;
    while (next.length && !next[next.length - 1]) next.pop();
    patch({ points: next });
  };

  return (
    <div className="grid gap-5">
      <PhotoPicker
        ctx={ctx}
        slot={isService ? "service" : "top-pick"}
        label={pick(locale, "Photo", "الصورة")}
        image={item.image}
        alt={photoAlt}
        onChange={(image) => patch({ image })}
      />
      {isService ? (
        <Field id="card-services-name" label={pick(locale, "Name", "الاسم")} counter={{ value: service.title, max: TEXT_LIMITS.serviceTitle.max }}>
          <Input
            id="card-services-name"
            className="h-11 text-base"
            value={service.title}
            autoComplete="off"
            onChange={(event) => patch({ title: event.target.value, image: { ...item.image, alt: event.target.value.trim() || photoAlt } })}
          />
        </Field>
      ) : (
        <>
          <Field id="card-top-picks-name" label={pick(locale, "Name", "الاسم")} counter={{ value: lines[0] ?? "", max: TEXT_LIMITS.topPickLine.max }}>
            <Input
              id="card-top-picks-name"
              className="h-11 text-base"
              value={lines[0] ?? ""}
              autoComplete="off"
              onChange={(event) => {
                const second = lines[1] ?? "";
                const nextName = second ? `${event.target.value}\n${second}` : event.target.value;
                patch({ name: nextName, image: { ...item.image, alt: event.target.value.trim() || photoAlt } });
              }}
            />
          </Field>
          <Field
            id="card-top-picks-name-second"
            label={pick(locale, "Second line (optional)", "السطر الثاني (اختياري)")}
            counter={{ value: lines[1] ?? "", max: TEXT_LIMITS.topPickLine.max }}
          >
            <Input
              id="card-top-picks-name-second"
              className="h-11 text-base"
              value={lines[1] ?? ""}
              autoComplete="off"
              onChange={(event) => patch({ name: event.target.value ? `${lines[0] ?? ""}\n${event.target.value}` : lines[0] ?? "" })}
            />
          </Field>
        </>
      )}
      <Field
        id="card-price"
        label={pick(locale, "Price", "السعر")}
        hint={pick(locale, "Numbers only. Currency is added for you.", "أرقام فقط. تتم إضافة العملة تلقائياً.")}
      >
        <div className="relative">
          <Input
            id="card-price"
            inputMode="decimal"
            autoComplete="off"
            className="h-11 text-base ps-3 pe-16"
            value={priceText}
            onChange={(event) => {
              const raw = event.target.value.replace(/[^0-9.]/g, "");
              setPriceText(raw);
              patch({ price: toStoredPrice(raw) });
            }}
          />
          <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-muted-foreground">{CURRENCY}</span>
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
            counter={{ value: item.description, max: isService ? TEXT_LIMITS.serviceDescription.max : TEXT_LIMITS.topPickDescription.max }}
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
      {isService && (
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
      )}
    </div>
  );
}
