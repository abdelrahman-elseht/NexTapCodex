// Owns the windows of one item on the "prices" screen: name, price and description; tags and more info (the Products
// screen's own lines); more photos; and section, visibility and code. What is typed is kept as it is typed
// (prices-typed.ts) and goes into the menu when the window closes. Excludes the item (prices-item.tsx).
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { plainBox } from "@/apps/owner/number-text";
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { MorePhotos, morePhotos } from "@/apps/owner/screens/catalog/more-photos";
import { ProductAdvanced } from "@/apps/owner/screens/catalog/product-advanced";
import { BottomSheet, SheetFrame } from "@/apps/owner/screens/catalog/sheet-parts";
import { SwitchRow } from "@/apps/owner/screens/live-editor/editors/controls";
import { PhotoPicker } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { MORE_PRODUCT_PHOTOS } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { useSetup } from "../step";
import { Chips, nameIt, priceText } from "./menu-fields";
import { movedTo, other, say, sectionOf, type Lang } from "./menu-model";
import { highestPrice, tooHigh } from "./prices-model";
import type { TypedState } from "./prices-typed";

const main = "h-[52px] w-full rounded-xl text-base font-semibold";
type Set = (patch: (now: CatalogProduct) => CatalogProduct) => void;

export function WordsSheet({ product, language, currency, typed, onClose }: { product: CatalogProduct; language: Lang; currency: string; typed: TypedState; onClose: () => void }) {
  const { locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const id = product.id;
  const now = typed.items[id] ?? {};
  const bad = typed.bad(id);
  const order = [locale, other(locale)] as const;
  const badName = bad.includes("en") || bad.includes("ar");
  const why = badName ? nameIt(locale, language)
    : bad.includes("price") ? (tooHigh(now.price ?? "") ? highestPrice(locale) : t("Type a price such as 75 or 12.50.", "اكتب سعرًا مثل 75 أو 12.50.")) : bad.length ? t("That cannot be saved. Make it shorter.", "لا يمكن حفظ هذا. اجعله أقصر.") : "";

  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("Name, price and description", "الاسم والسعر والوصف")} onClose={onClose}
        footer={<>
          {why && <p role="alert" className="text-sm text-destructive">{why}</p>}
          <Button type="button" className={main} disabled={Boolean(why)} data-words-done onClick={onClose}>{t("Done", "تم")}</Button>
        </>}>
        {order.map((lang) => (
          <label key={lang} className="grid gap-1 text-sm font-medium">
            {lang === "en" ? t("Name in English", "الاسم بالإنجليزية") : t("Name in Arabic", "الاسم بالعربية")}
            <Input dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} data-name={lang} maxLength={200} className="h-12 text-base" value={now[lang] ?? product.title[lang] ?? ""}
              {...(badName && lang === language ? { "aria-invalid": true } : {})} onChange={(event) => typed.type(id, lang === "en" ? { en: event.target.value } : { ar: event.target.value })} />
          </label>
        ))}
        <label className="grid gap-1 text-sm font-medium">{t(`Price (${currency})`, `السعر (${currency})`)}
          <Input inputMode="decimal" dir="ltr" autoComplete="off" maxLength={12} data-price className="h-12 text-base tabular-nums" value={now.price ?? priceText(product.priceMinor)}
            {...(bad.includes("price") ? { "aria-invalid": true } : {})} onChange={(event) => typed.type(id, { price: plainBox(event.target) })} />
        </label>
        {order.map((lang) => {
          const field = lang === "en" ? "descEn" : "descAr";
          return (
            <label key={lang} className="grid gap-1 text-sm font-medium">
              {lang === "en" ? t("Description in English", "الوصف بالإنجليزية") : t("Description in Arabic", "الوصف بالعربية")}
              <Textarea dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} data-desc={lang} maxLength={2000} className="text-base" value={now[field] ?? product.description?.[lang] ?? ""}
                onChange={(event) => typed.type(id, lang === "en" ? { descEn: event.target.value } : { descAr: event.target.value })} />
            </label>
          );
        })}
      </SheetFrame>
    </BottomSheet>
  );
}

export function TagsSheet({ product, language, typed, onClose }: { product: CatalogProduct; language: Lang; typed: TypedState; onClose: () => void }) {
  const { locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [line, setLine] = useState<string | null>("tags");
  const details = typed.items[product.id]?.details;
  const bad = typed.bad(product.id).includes("details");

  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("Tags and more info", "العلامات ومعلومات أكثر")} onClose={onClose}
        footer={<>
          {bad && <p role="alert" className="text-sm text-destructive">{language === "en" ? t("Fill in English what you added: a tag, or an info's name and answer.", "اكتب بالإنجليزية ما أضفته: العلامة، أو اسم المعلومة وقيمتها.") : t("Fill in Arabic what you added: a tag, or an info's name and answer.", "اكتب بالعربية ما أضفته: العلامة، أو اسم المعلومة وقيمتها.")}</p>}
          <Button type="button" className={main} disabled={bad} data-tags-done onClick={onClose}>{t("Done", "تم")}</Button>
        </>}>
        <div>
          <ProductAdvanced product={details ? { ...product, details } : product} locale={locale} language={language} fields={[]} optionGroups={[]}
            open={line} onToggle={(next) => setLine((now) => (now === next ? null : next))}
            onChange={(patch) => { if (patch.details) typed.type(product.id, { details: patch.details }); }} />
        </div>
      </SheetFrame>
    </BottomSheet>
  );
}

export function MorePhotosSheet({ menu, product, set, onClose }: { menu: CatalogDraft; product: CatalogProduct; set: Set; onClose: () => void }) {
  const { businessId, pageId, locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const extras = morePhotos(product, menu.products, locale);
  const held = product.details?.photos?.length ?? 0;

  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("More photos", "صور أكثر")} onClose={onClose} footer={<Button type="button" className={main} onClick={onClose}>{t("Done", "تم")}</Button>}>
        {extras.length > 0 && <MorePhotos businessId={businessId} pageId={pageId} locale={locale} product={product} photos={extras} types={menu.photoTypes}
          onChange={(next) => set((now) => ({ ...now, ...(next.details ? { details: next.details } : {}), options: next.options }))} />}
        {held < MORE_PRODUCT_PHOTOS && <PhotoPicker key={held} ctx={{ businessId, pageId, locale }} slot="catalog" label={t("Add another photo", "أضف صورة أخرى")} alt={say(product.title, locale)} image={null}
          onChange={(image) => {
            const assetId = image.mediaAssetId;
            if (!assetId) return;
            set((now) => (assetId === now.imageAssetId || now.details?.photos?.some((photo) => photo.imageAssetId === assetId) ? now
              : { ...now, details: { ...now.details, photos: [...(now.details?.photos ?? []), { imageAssetId: assetId }] } }));
          }} />}
      </SheetFrame>
    </BottomSheet>
  );
}

export function PlaceSheet({ menu, product, typed, set, onClose }: { menu: CatalogDraft; product: CatalogProduct; typed: TypedState; set: Set; onClose: () => void }) {
  const { locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const bad = typed.bad(product.id).includes("code");
  // The section it was put in first; choosing another changes that one only.
  const chosen = (menu.categories.find((each) => each.id === sectionOf(product)) ?? menu.categories.find((each) => product.categoryIds?.includes(each.id)))?.id ?? null;

  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("Section, visibility, code", "القسم والظهور والرمز")} onClose={onClose}
        footer={<Button type="button" className={main} data-place-done onClick={onClose}>{t("Done", "تم")}</Button>}>
        <div className="grid gap-2">
          <span className="text-sm font-medium">{t("Section", "القسم")}</span>
          <Chips label={t("Section", "القسم")} chosen={chosen} onChoose={(id) => set((now) => ({ ...now, categoryIds: movedTo(now, id, chosen ?? undefined) }))}
            list={menu.categories.map((each) => ({ id: each.id, name: say(each.title, locale) }))} />
        </div>
        <SwitchRow checked={!product.visible} onCheckedChange={(hidden) => set((now) => ({ ...now, visible: !hidden }))} label={t("Hidden from guests", "مخفي عن العملاء")} />
        <label className="grid gap-1 text-sm font-medium">{t("Item code", "رمز الصنف")}
          <Input dir="ltr" maxLength={80} data-code className="h-12 text-base" value={typed.items[product.id]?.code ?? product.productCode} {...(bad ? { "aria-invalid": true } : {})}
            onChange={(event) => typed.type(product.id, { code: event.target.value })} />
          <span className="font-normal text-muted-foreground">{t("Filled in for you. You can leave it.", "يُملأ تلقائيًا. يمكنك تركه.")}</span>
          {bad && <span role="alert" className="font-normal text-destructive">{t("Type a code no other item has.", "اكتب رمزًا لا يستخدمه صنف آخر.")}</span>}
        </label>
      </SheetFrame>
    </BottomSheet>
  );
}
