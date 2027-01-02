// Owns one item inside the "prices" screen, laid out as the Products screen's product page, shorter: photo, name and price,
// a box for each group of choices, "Add to this item", then its tags, more photos, and section, visibility and code. The
// group boxes and their window are the Products screen's. Excludes the windows (prices-item-sheets.tsx) and saving.
import { useState } from "react";
import { Eye, FolderClosed, Images, Pencil, Plus, Tag } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { needsMainPrice, noGuestPrice, type CatalogDraft, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { GroupBox } from "@/apps/owner/screens/catalog/group-box";
import { morePhotos, morePhotosCount } from "@/apps/owner/screens/catalog/more-photos";
import { orderLimit } from "@/apps/owner/screens/catalog/option-model";
import { OptionFlow } from "@/apps/owner/screens/catalog/option-flow";
import { PhotoPicker } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { productTagLabel, productTagsFrom } from "@/apps/owner/screens/live-editor/editors/product-tags";
import { useSetup, useStepFrame } from "../step";
import { priceWords } from "./menu-fields";
import { say, type Lang } from "./menu-model";
import { zeroWords } from "./prices-model";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { MorePhotosSheet, PlaceSheet, TagsSheet, WordsSheet } from "./prices-item-sheets";
import type { TypedState } from "./prices-typed";
import { SetupRow } from "./setup-row";

type Props = {
  menu: CatalogDraft; product: CatalogProduct; language: Lang; currency: string; typed: TypedState; problem: string;
  onChange: (change: (draft: CatalogDraft) => CatalogDraft) => void;
  onBack: () => void;
  onGuest: () => void;
};

export function ItemView({ menu, product, language, currency, typed, problem, onChange, onBack, onGuest }: Props) {
  const { businessId, pageId, locale, model } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [open, setOpen] = useState<"words" | "tags" | "photos" | "place" | null>(null);
  // a group window that a reload closed opens again with what was typed in it
  const [flow, setFlow] = useState<{ groupId?: string | undefined } | null>(() => (typed.group?.at === product.id ? { groupId: typed.group.groupId } : null));
  const id = product.id;
  const name = say(product.title, locale);
  const description = say(product.description, locale);
  const unsaved = typed.bad(id);
  const commit = () => typed.commit(id);
  /** Changes one field of this item on the newest menu. */
  const set = (patch: (now: CatalogProduct) => CatalogProduct) => onChange((draft) => ({ ...draft, products: draft.products.map((each) => (each.id === id ? patch(each) : each)) }));

  useStepFrame({
    title: name, bare: true, onBack, primary: t("Done", "تم"), skip: null, hint: problem, keep: commit,
    onPrimary: () => { commit(); onBack(); return false; },
  });

  const tags = productTagsFrom(product.details).map((tag) => productTagLabel(tag, locale));
  const extras = morePhotos(product, menu.products, locale);
  const sections = menu.categories.filter((each) => product.categoryIds?.includes(each.id)).map((each) => say(each.title, locale)).join(t(", ", "، "));
  const limit = orderLimit(product.options, locale);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3" data-item-view={id}>
      {/* the drawing's photo is a short band; the picker's wide look is taller, as the Products screen shows it */}
      <div className="[&_.h-40]:h-28">
        <PhotoPicker ctx={{ businessId, pageId, locale }} slot="catalog" look="wide" removable label={t("Photo", "الصورة")} alt={name}
          image={product.imageAssetId ? { src: "", alt: name, mediaAssetId: product.imageAssetId, ...(product.imageContentType ? { mediaContentType: product.imageContentType } : {}) } : null}
          onChange={(next) => set((now) => ({ ...now, imageAssetId: next.mediaAssetId ?? null, imageContentType: next.mediaContentType ?? null }))} />
      </div>

      <div className="grid gap-1">
        <div className="flex items-start justify-between gap-3">
          <h1 className="min-w-0 text-2xl font-semibold break-words"><bdi>{name}</bdi></h1>
          <p className="shrink-0 pt-1 tabular-nums">
            {product.priceMinor === null ? <span className="text-sm text-muted-foreground">{needsMainPrice(product) ? t("No main price", "بلا سعر أساسي") : t("No price", "بلا سعر")}</span>
              : <><span className="text-xl font-semibold">{priceWords(product.priceMinor)}</span> <span className="text-sm font-medium">{currency}</span></>}
          </p>
        </div>
        {product.priceMinor === null && <p data-unseen className="text-sm font-medium">{needsMainPrice(product) ? t("Guests don’t see it until it has a main price.", "لا يراه العملاء قبل كتابة سعره الأساسي.") : t("Guests don’t see it until it has a price.", "لا يراه العملاء قبل كتابة سعره.")}</p>}
        {product.priceMinor === 0 && product.visible && <p data-zero className="text-sm font-medium">{zeroWords(locale, currencyLabel(pageCurrency(model), locale))}</p>}
        <div className="flex items-start justify-between gap-3">
          <p dir="auto" className="min-w-0 text-sm break-words text-muted-foreground">{description || t("No description", "بلا وصف")}</p>
          <Button type="button" variant="outline" size="touch-icon" data-words data-help="tour.setup.prices.words" aria-label={t("Edit name, price and description", "عدّل الاسم والسعر والوصف")} onClick={() => setOpen("words")}><Pencil aria-hidden="true" /></Button>
        </div>
        {unsaved.length > 0 && <p role="alert" className="text-sm text-destructive">{t("Something you typed is not saved yet. Press the pencil or the row to fix it.", "بعض ما كتبته لم يُحفظ بعد. افتحه وصحّحه.")}</p>}
      </div>

      {product.options.map((group) => <GroupBox key={group.id} plain businessId={businessId} pageId={pageId} locale={locale} currency={currency} group={group} products={menu.products} onEdit={() => setFlow({ groupId: group.id })} />)}
      {(limit.blocked || limit.warning) && <p role="status" className={limit.blocked ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{limit.blocked ?? limit.warning}</p>}
      <Button type="button" variant="outline" size="touch" data-add-to-item data-help="tour.setup.prices.extras" className="h-12 w-full rounded-xl border-dashed text-base font-semibold" onClick={() => setFlow({})}>
        <Plus aria-hidden="true" />{t("Add to this item", "أضف إلى هذا الصنف")}
      </Button>

      <div>
        <SetupRow icon={Tag} testId="tags" help="tour.setup.prices.tags" title={t("Tags and more info", "العلامات ومعلومات أكثر")} sub={tags.join(t(" · ", " · ")) || t("None yet", "لا يوجد بعد")} onPress={() => setOpen("tags")} />
        <SetupRow icon={Images} testId="photos" title={t("More photos", "صور أكثر")} sub={extras.length ? morePhotosCount(locale, extras.length) : t("None yet", "لا يوجد بعد")}
          end={<Plus aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />} onPress={() => setOpen("photos")} />
        <SetupRow icon={FolderClosed} testId="place" help="tour.setup.prices.place" title={t("Section, visibility, code", "القسم والظهور والرمز")}
          sub={`${sections || t("No section", "بلا قسم")} · ${!product.visible ? t("hidden from guests", "مخفي عن العملاء") : needsMainPrice(product) ? t("not shown without a main price", "لا يظهر بلا سعر أساسي") : noGuestPrice(product) ? t("not shown without a price", "لا يظهر بلا سعر") : t("shown to guests", "يراه العملاء")}`} onPress={() => setOpen("place")} />
        <SetupRow icon={Eye} testId="guests" help="tour.setup.prices.guests" title={t("As guests see it", "كما يراه العميل")} onPress={onGuest} />
      </div>

      {open === "words" && <WordsSheet product={product} language={language} currency={currency} typed={typed} onClose={() => { commit(); setOpen(null); }} />}
      {open === "tags" && <TagsSheet product={product} language={language} typed={typed} onClose={() => { commit(); setOpen(null); }} />}
      {open === "photos" && <MorePhotosSheet menu={menu} product={product} set={set} onClose={() => setOpen(null)} />}
      {open === "place" && <PlaceSheet menu={menu} product={product} typed={typed} set={set} onClose={() => { commit(); setOpen(null); }} />}
      {flow && <OptionFlow businessId={businessId} pageId={pageId} locale={locale} pageLanguage={language} currency={currency} itemId={id} itemName={name} products={menu.products}
        options={product.options} groupId={flow.groupId} onChange={(options) => set((now) => ({ ...now, options }))} onClose={() => { typed.holdGroup(id, flow.groupId, null); setFlow(null); }}
        held={typed.group?.at === id && typed.group.groupId === flow.groupId ? typed.group.held : undefined} onHold={(held) => typed.holdGroup(id, flow.groupId, held)} />}
    </div>
  );
}
