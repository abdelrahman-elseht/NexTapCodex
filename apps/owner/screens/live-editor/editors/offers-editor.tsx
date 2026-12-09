// Owns bundle offers: title, description, products, one fixed bundle price, list, and end actions.
// Excludes per-product discounts (catalog-products-editor.tsx) and schedule persistence (offers-api.ts); bundle photos use the first product's photo.
// An offer's draft is replaced on every save, so the full product list is always sent. A product belongs to one offer at a time.
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerConflictError } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { pick } from "../copy";
import { loadCatalog, type CatalogState } from "./catalog-api";
import { Chips, Field } from "./controls";
import { TEXT_LIMITS, offerDescriptionMax } from "../text-limits";
import { EditorFooter } from "./editor-footer";
import type { EditorContext } from "./photo-picker";
import { endOffer, listOffers, saveOffer, type OfferSchedule } from "./offers-api";

type Props = { ctx: EditorContext; onSaved: () => void; onCancel: () => void };
type Editing = { offer: OfferSchedule | null; productIds: string[]; query: string; title: string; description: string; price: string };

export function bundleDraftFrom(value: Pick<Editing, "productIds" | "title" | "description" | "price">, locale: "en" | "ar", badge: OfferSchedule["draft"]["badge"] = null): OfferSchedule["draft"] {
  const title = value.title.trim();
  const priceMinor = Math.round(Number(value.price) * 100);
  if (!title) throw new Error(pick(locale, "Enter an offer title.", "أدخل عنوان العرض."));
  if (title.length > TEXT_LIMITS.offerTitle.max) throw new Error(pick(locale, `Use at most ${TEXT_LIMITS.offerTitle.max} characters for the title.`, `استخدم ${TEXT_LIMITS.offerTitle.max} حرفًا للعنوان كحد أقصى.`));
  // A two-line title leaves one line for the description on the offer card.
  const descriptionMax = offerDescriptionMax(title);
  if (value.description.trim().length > descriptionMax) throw new Error(descriptionMax < TEXT_LIMITS.offerDescription.max
    ? pick(locale, `With a two-line title, keep the description to ${descriptionMax} characters, or shorten the title to 14.`, `مع عنوان من سطرين، اجعل الوصف ${descriptionMax} حرفًا، أو اختصر العنوان إلى 14.`)
    : pick(locale, `Use at most ${descriptionMax} characters for the description.`, `استخدم ${descriptionMax} حرفًا للوصف كحد أقصى.`));
  if (value.productIds.length === 0 || value.productIds.length > 50 || !Number.isFinite(priceMinor) || priceMinor <= 0 || priceMinor > 100_000_000) throw new Error(pick(locale, "Choose products and enter a bundle price above 0.", "اختر المنتجات وأدخل سعر حزمة أكبر من 0."));
  return { productIds: value.productIds, discount: { type: "price", value: priceMinor }, badge, title, ...(value.description.trim() ? { description: value.description.trim() } : {}) };
}

export function OffersEditor({ ctx, onSaved, onCancel }: Props) {
  const { locale } = ctx;
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [offers, setOffers] = useState<OfferSchedule[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadCatalog(ctx), listOffers(ctx)])
      .then(([value, list]) => { if (!cancelled) { setCatalog(value); setOffers(list); } })
      .catch((reason: unknown) => { if (!cancelled) setError(asError(reason).message); });
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  if (!catalog || !offers) return error ? <p role="alert" className="px-4 py-4 text-sm text-destructive">{error}</p> : <p role="status" className="px-4 py-4 text-sm text-muted-foreground">{pick(locale, "Loading offers", "جار تحميل العروض")}</p>;

  const productName = (id: string) => {
    const product = catalog.products.find((entry) => entry.id === id);
    return product ? product.title[locale] || product.title.en || product.title.ar : id;
  };
  const summary = (offer: OfferSchedule) => offer.draft.discount.type === "percent" ? `-${offer.draft.discount.value}%`
    : offer.draft.discount.type === "price" ? pick(locale, "Bundle price", "سعر الحزمة") : pick(locale, "Amount off", "قيمة الخصم");

  function startEdit(offer: OfferSchedule | null) {
    setError(null);
    const productIds = offer?.draft.productIds ?? [];
    setEditing({ offer, productIds, query: "", title: offer?.draft.title ?? "", description: offer?.draft.description ?? "", price: offer?.draft.discount.type === "price" ? String(offer.draft.discount.value / 100) : "" });
  }

  function toggleProduct(id: string) {
    if (!editing) return;
    const selected = editing.productIds.includes(id);
    if (!selected && editing.productIds.length >= 50) return setError(pick(locale, "An offer can hold up to 50 products.", "يمكن أن يضم العرض حتى 50 منتجًا."));
    setError(null);
    setEditing({ ...editing, productIds: selected ? editing.productIds.filter((entry) => entry !== id) : [...editing.productIds, id] });
  }

  async function save() {
    if (!editing) return;
    let draft: OfferSchedule["draft"];
    try {
      draft = bundleDraftFrom(editing, locale, editing.offer?.draft.badge ?? null);
    } catch (reason) {
      return setError(asError(reason).message);
    }
    try {
      // A product can be in one offer only: take the chosen products out of any other offer first.
      for (const other of offers!) {
        if (other.id === editing.offer?.id) continue;
        const overlap = other.draft.productIds.filter((id) => draft!.productIds.includes(id));
        if (overlap.length === 0) continue;
        const remaining = other.draft.productIds.filter((id) => !overlap.includes(id));
        if (remaining.length > 0) await saveOffer(ctx, other, { ...other.draft, productIds: remaining });
        else await endOffer(ctx, other);
      }
      await saveOffer(ctx, editing.offer, draft);
      onSaved();
    } catch (reason) {
      setError(reason instanceof OwnerConflictError
        ? pick(locale, "Offers changed in another tab. Close and open them again.", "تغيرت العروض في تبويب آخر. أغلقها وافتحها مرة أخرى.")
        : asError(reason).message);
    }
  }

  async function end(offer: OfferSchedule) {
    try {
      await endOffer(ctx, offer);
      onSaved();
    } catch (reason) {
      setError(asError(reason).message);
    }
  }

  if (editing) {
    const query = editing.query.trim().toLowerCase();
    const shown = catalog.products.filter((product) => {
      const name = productName(product.id).toLowerCase();
      return (!query || name.includes(query)) || editing.productIds.includes(product.id);
    });
    return (
      <>
        <div className="min-h-0 flex-1 overflow-y-auto grid gap-4 px-4 py-4">
          <Field id="bundle-title" label={pick(locale, "Title", "العنوان")} counter={{ value: editing.title, max: TEXT_LIMITS.offerTitle.max }}><Input id="bundle-title" value={editing.title} maxLength={TEXT_LIMITS.offerTitle.max} onChange={(event) => setEditing({ ...editing, title: event.target.value })} className="min-h-11" /></Field>
          <Field id="bundle-description" label={pick(locale, "Description", "الوصف")} counter={{ value: editing.description, max: offerDescriptionMax(editing.title) }}><Input id="bundle-description" value={editing.description} maxLength={TEXT_LIMITS.offerDescription.max} onChange={(event) => setEditing({ ...editing, description: event.target.value })} className="min-h-11" /></Field>
          <Field id="offer-search" label={pick(locale, "Products", "المنتجات")} hint={pick(locale, "Tap to add or remove. Search by name.", "اضغط للإضافة أو الإزالة. ابحث بالاسم.")}>
            <Input id="offer-search" type="search" value={editing.query} onChange={(event) => setEditing({ ...editing, query: event.target.value })} className="min-h-11" />
          </Field>
          <Chips
            label={pick(locale, "Products in this offer", "المنتجات في هذا العرض")}
            selected={editing.productIds}
            options={shown.map((product) => ({ value: product.id, label: productName(product.id) }))}
            onToggle={toggleProduct}
          />
          <Field id="bundle-price" label={pick(locale, "Bundle price (EGP)", "سعر الحزمة (ج.م)")}><Input id="bundle-price" inputMode="decimal" value={editing.price} onChange={(event) => setEditing({ ...editing, price: event.target.value.replace(/[^\d.]/g, "") })} className="min-h-11" /></Field>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <EditorFooter locale={locale} error={null} canDelete={false} onCancel={() => setEditing(null)} onDone={() => void save()} onDelete={() => undefined} />
      </>
    );
  }

  return (
    <div className="grid gap-3 px-4 py-4">
      {offers.length === 0 && <p className="text-sm text-muted-foreground">{pick(locale, "No offers yet.", "لا توجد عروض بعد.")}</p>}
      {offers.map((offer) => (
        <div key={offer.id} className="grid gap-2 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium">{offer.draft.productIds.map(productName).join("، ")}</span>
            <span className="tabular-nums">{summary(offer)}</span>
          </div>
          <div className="flex gap-2">
            {offer.draft.discount.type === "price" && <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => startEdit(offer)}>{pick(locale, "Edit", "تعديل")}</Button>}
            <Button type="button" variant="ghost" className="min-h-11 flex-1" onClick={() => void end(offer)}>{pick(locale, "End offer", "إنهاء العرض")}</Button>
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" className="min-h-11" onClick={() => startEdit(null)}>
        <Plus aria-hidden="true" />
        {pick(locale, "Add offer", "إضافة عرض")}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>{pick(locale, "Close", "إغلاق")}</Button>
      </div>
    </div>
  );
}
