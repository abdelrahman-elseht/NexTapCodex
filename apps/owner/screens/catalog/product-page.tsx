// Owns one product's page, laid out like the card a customer sees: photo, name and price, the offer, a box for each
// choice group with its Edit, then the quiet lines and copy, delete and move. Emits draft updates; "+ Add to this item"
// and Save sit in the bottom bar (publish-bar.tsx), the group window is option-flow.tsx and the offer offer-sheet.tsx.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { TourButton } from "@/apps/owner/ui";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import { arMinutes } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import { prepMinutesOf, prepWordsOf } from "@/workers/phase1-foundation/src/domain/prep-time";
import { SwitchRow } from "../live-editor/editors/controls";
import { SoldOutSwitch, isSoldOutNow } from "../live-editor/editors/sold-out-switch";
import { PhotoPicker } from "../live-editor/editors/photo-picker";
import { PrepTimeField } from "../live-editor/editors/prep-time-field";
import type { OfferSchedule } from "../live-editor/editors/offers-api";
import { needsMainPrice, noGuestPrice, type CatalogCategory, type CatalogProduct, type CustomField, type Locale, type OptionGroup, type PhotoTypes } from "./catalog-model";
import { prepBoxProblem, priceBoxProblem, priceText, typedPrep, typedPrice, type Boxes } from "./boxes";
import { GroupBox } from "./group-box";
import { orderLimit } from "./option-model";
import { money, type OfferCell } from "./offer-view";
import { nameOf, ProductThumb } from "./product-row";
import { MorePhotos, morePhotos, morePhotosCount } from "./more-photos";
import { ProductAdvanced } from "./product-advanced";
import { BottomSheet, QuietLine, SheetFrame } from "./sheet-parts";
import { Sticker } from "./sticker";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

export type ProductPageProps = {
  businessId: string; pageId: string; locale: Locale; pageLanguage: Locale | undefined; currency: string;
  product: CatalogProduct; products: CatalogProduct[]; categories: CatalogCategory[];
  fields: CustomField[]; optionGroups: OptionGroup[];
  /** Stored types of the extra and choice photos. */
  photoTypes?: PhotoTypes | undefined;
  errors: Record<string, string>; saving: boolean;
  onChange: (product: CatalogProduct) => void; onEdit: () => void; onEditGroup: (groupId: string) => void;
  /** Where it stands among the products it is listed with, counted from 0; Up and Down move it there. */
  place: { at: number; count: number };
  onDuplicate: () => void; onDelete: () => void; onMove: (offset: -1 | 1) => void;
  /** A number box of this product holds something that is not a number: no save may send the older one. */
  onBadNumber: (productId: string, bad: boolean) => void;
  /** What is typed in the price and Ready in boxes, shared with the list. */
  boxes: Boxes; onBoxes: (patch: Boxes) => void;
  /** Null when the offers could not be read. `offerPays`: the price it gives now, when it runs. */
  offer: OfferCell | null; schedule: OfferSchedule | null; offerPays: number | null; onOffer: () => void;
  /** Guests certainly do not see this product now, so deleting it takes nothing from them. */
  unseenByGuests: boolean;
  /** False: a helper without publish access, so no words say "you publish". */
  mayPublish?: boolean;
  /** What deleting also does to the product's offer, said in the question. */
  offerNote?: string | undefined;
};

export function ProductPage(props: ProductPageProps) {
  const { businessId, pageId, locale, currency, product, products, categories, errors, saving, onChange, onEdit, boxes, onBoxes, offer, schedule, offerPays } = props;
  const language = props.pageLanguage ?? locale;
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The only category the item is in, pressed again: asked first, because customers do not see an item with none.
  const [takingOut, setTakingOut] = useState<CatalogCategory | null>(null);
  // For the lessons, as the page was when opened: a lesson's own change must not count.
  const [wasHidden] = useState(!product.visible);
  const [nowhere] = useState(() => categories.every((category) => product.categoryIds?.includes(category.id)));
  const [words, setWords] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (line: string) => setOpen((now) => now === line ? null : line);
  const [badBoxes, setBadBoxes] = useState<string[]>([]);
  const markBox = (box: string, bad: boolean) => setBadBoxes((now) => bad === now.includes(box) ? now : bad ? [...now, box] : now.filter((entry) => entry !== box));
  const price = priceText(product, boxes), priceError = priceBoxProblem(boxes, locale) || errors[`${product.id}:priceMinor`];
  // only a time that cannot be saved stays in the box (and blocks Save): the rest goes straight into the draft
  const prepTyped = prepBoxProblem(boxes, locale) ? boxes.prep! : null;
  const badNumber = Boolean(priceBoxProblem(boxes, locale)) || prepTyped !== null || badBoxes.length > 0;
  useEffect(() => {
    props.onBadNumber(product.id, badNumber);
    return () => props.onBadNumber(product.id, false);
  }, [badNumber]);
  // The switch answers later than it was pressed: it changes the product as it is by then, not as it was.
  const latest = useRef(product);
  latest.current = product;
  const title = nameOf(product, locale);
  const titleError = errors[`${product.id}:title.en`] || errors[`${product.id}:title.ar`];
  const codeError = errors[`${product.id}:productCode`];
  const description = product.description?.[locale] || product.description?.en || product.description?.ar;
  const set = (patch: Partial<CatalogProduct>) => { onEdit(); onChange({ ...product, ...patch }); };
  const setPrice = (input: string) => { onBoxes({ price: input }); onEdit(); const patch = typedPrice(input); if (patch) set(patch); };
  const setPrep = (input: string) => { onBoxes({ prep: input }); onEdit(); const patch = typedPrep(product, input, locale); if (patch) set(patch); };

  const limit = orderLimit(product.options, locale);
  const chosen = product.categoryIds ?? [];
  const categoryName = (category: CatalogCategory) => category.title[locale] || category.title.en || category.title.ar || category.id;
  const inCategories = categories.filter((category) => chosen.includes(category.id)).map(categoryName).join(text(locale, ", ", "، "));
  const minutes = prepMinutesOf(product.details), prepWords = prepWordsOf(product.details ?? {}, locale);
  // The items that offer this one as a choice: deleting it takes it off their choices.
  const hosts = products.filter((entry) => entry.id !== product.id && entry.options.some((group) => group.values.some((choice) => typeof choice === "object" && "productId" in choice && choice.productId === product.id)));
  const percent = offerPays !== null && product.priceMinor ? Math.round((1 - offerPays / product.priceMinor) * 100) : null;
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  const extras = morePhotos(product, products, locale);

  // One column that may be narrower than its content, so a long value on a quiet line is cut, not pushed off the screen.
  return <div role="group" aria-label={product.productCode} className="grid grid-cols-[minmax(0,1fr)] gap-3" data-testid={`product-${product.productCode}`} data-help="catalog.product" data-help-item={product.id}>
    <PhotoPicker ctx={{ businessId, pageId, locale }} slot="catalog" look="wide" removable label={text(locale, "Photo", "الصورة")} alt={title}
      image={product.imageAssetId ? { src: "", alt: title, mediaAssetId: product.imageAssetId, ...(product.imageContentType ? { mediaContentType: product.imageContentType } : {}) } : null}
      onChange={(next) => set({ imageAssetId: next.mediaAssetId ?? null, imageContentType: next.mediaContentType ?? null })} />

    <div className="grid gap-1">
      {/* The name has its own line; a lesson reads it from this first child. */}
      <div data-help="catalog.product.open" className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 break-words text-2xl font-semibold tracking-tight">{title}</h2>
        <p className="shrink-0 pt-1 text-end tabular-nums">
          {product.priceMinor === null ? <span className="text-sm text-muted-foreground">{needsMainPrice(product) ? text(locale, "No main price", "بلا سعر أساسي") : text(locale, "No price", "بلا سعر")}</span> : <>
            {offerPays !== null && <><s className="me-1.5 text-sm text-muted-foreground">{money(product.priceMinor)}</s><span className="sr-only">{text(locale, "now", "الآن")} </span></>}
            <span className="text-xl font-semibold">{money(offerPays ?? product.priceMinor)}</span> <span className="text-sm font-medium">{currency}</span>
          </>}
        </p>
      </div>
      <div className="flex items-start justify-between gap-3">
        <p dir="auto" className="min-w-0 break-words text-sm text-muted-foreground">{description || text(locale, "No description", "بلا وصف")}</p>
        <Button type="button" variant="ghost" size="touch" data-help="catalog.product.words" className="shrink-0" aria-label={text(locale, "Edit name, price and description", "عدّل الاسم والسعر والوصف")} onClick={() => setWords(true)}>{text(locale, "Edit", "تعديل")}<Next aria-hidden="true" /></Button>
      </div>
      {isSoldOutNow(product.soldOutUntilUtc) && <p className="text-sm text-destructive">{text(locale, "Sold out today", "نفد اليوم")}</p>}
      {!product.visible && <p className="text-sm font-medium">{text(locale, "Hidden from customers", "مخفي عن العملاء")}</p>}
      {wasHidden && !product.visible && <span className="sr-only" data-help="catalog.product.was-hidden" />}
      {nowhere && <span className="sr-only" data-help="catalog.product.category.nowhere" />}
      {props.place.count <= 1 && <span className="sr-only" data-help="catalog.product.place.alone" />}
      {noGuestPrice(product) && <p className="text-sm text-muted-foreground">{needsMainPrice(product) ? text(locale, "Customers don’t see it until it has a main price.", "لا يراه العملاء حتى تكتب سعره الأساسي.") : text(locale, "Customers don’t see it until it has a price.", "لا يراه العملاء حتى تكتب سعره.")}</p>}
      {titleError && <p role="alert" className="text-sm text-destructive">{titleError}</p>}
      {priceError && <p role="alert" className="text-sm text-destructive">{priceError}</p>}
      {!chosen.length && <p className="text-sm text-muted-foreground">{text(locale, "Customers don’t see it: it is in no category.", "لا يراه العملاء: ليس في أي فئة.")}
        {categories.length > 0 && <Button type="button" variant="link" size="touch" className="px-2" onClick={() => setOpen("category")}>{text(locale, "Choose one", "اختر فئة")}</Button>}</p>}
    </div>

    <div className="flex min-h-16 items-center gap-3 border-y py-2">
      <span className="relative flex size-12 shrink-0 items-center justify-center">
        <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-12" />
        {schedule && <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center"><Sticker badge={schedule.draft.badge} words={schedule.draft.stickerText} percent={percent} locale={locale} small /></span>}
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="break-words text-sm font-medium">{offer ? schedule ? offer.value : text(locale, "No offer", "بلا عرض") : text(locale, "Offers are not available", "العروض غير متاحة")}</span>
        {schedule && offer && <span className="text-xs text-muted-foreground">{offer.label}</span>}
      </span>
      {offer && <Button type="button" variant="ghost" size="touch" data-help="catalog.product.offer" className="shrink-0 font-semibold" onClick={props.onOffer}>{schedule ? text(locale, "Change", "تغيير") : text(locale, "Add offer", "أضف عرضًا")}</Button>}
    </div>

    <section data-help="catalog.product.options" aria-label={text(locale, "Choices and extras", "الاختيارات والإضافات")} className="grid gap-2">
      {!product.options.length && <p data-help="catalog.product.options.none" className="text-sm text-muted-foreground">{text(locale, "No choices or extras yet.", "لا توجد اختيارات أو إضافات بعد.")}</p>}
      {product.options.map((group) => <GroupBox key={group.id} businessId={businessId} pageId={pageId} locale={locale} currency={currency} group={group} products={products} onEdit={() => props.onEditGroup(group.id)} />)}
      {(limit.blocked || limit.warning) && <p role="status" data-help="catalog.product.options.limit" className={cn("text-sm", limit.blocked ? "text-destructive" : "text-muted-foreground")}>{limit.blocked ?? limit.warning}</p>}
    </section>

    <div>
      <QuietLine label={text(locale, "Category", "الفئة")} help="catalog.product.category" value={inCategories || text(locale, "No category", "بلا فئة")} open={open === "category"} onToggle={() => toggle("category")}>
        {!categories.length ? <p className="text-sm text-muted-foreground">{text(locale, "There are no categories yet. Add one on Products.", "لا توجد فئات بعد. أضف فئة في «المنتجات».")}</p>
          : <div className="grid gap-2">
            <div role="group" aria-label={text(locale, "Category", "الفئة")} data-help="catalog.product.category.list" className="flex flex-wrap gap-2">
              {categories.map((category) => {
                const on = chosen.includes(category.id);
                return <button key={category.id} type="button" aria-pressed={on} onClick={() => {
                  if (on && chosen.length === 1) setTakingOut(category);
                  else set({ categoryIds: on ? chosen.filter((id) => id !== category.id) : [...chosen, category.id] });
                }} className={cn("min-h-11 rounded-lg border px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", on ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>{categoryName(category)}</button>;
              })}
            </div>
            <p className="text-sm text-muted-foreground">{text(locale, "Shown in each one you pick.", "يظهر في كل فئة تختارها.")}</p>
          </div>}
      </QuietLine>
      <QuietLine label={text(locale, "Ready in", "جاهز خلال")} help="catalog.product.ready" bad={prepTyped !== null}
        value={prepTyped ?? prepWords ?? (minutes === null ? text(locale, "Not set", "غير محدد") : text(locale, `${minutes} min`, arMinutes(minutes)))} open={open === "ready" || prepTyped !== null} onToggle={() => toggle("ready")}>
        <PrepTimeField id={`${product.id}-ready-in`} help="catalog.product.ready.input" locale={locale} details={product.details} typed={prepTyped} onType={setPrep} />
      </QuietLine>
      <div className="border-t py-0.5">
        {/* Sold out today saves by itself; it never waits for Save or Publish. */}
        <SoldOutSwitch brief businessId={businessId} pageId={pageId} productId={product.id} until={product.soldOutUntilUtc} locale={locale}
          onChange={(until) => onChange({ ...latest.current, soldOutUntilUtc: until })} />
      </div>
      <div data-help="catalog.product.hidden" className="border-t py-0.5">
        <SwitchRow checked={!product.visible} onCheckedChange={(hidden) => set({ visible: !hidden })} label={text(locale, "Hidden from customers", "مخفي عن العملاء")} />
      </div>
      <ProductAdvanced product={product} locale={locale} language={language} onChange={set} onBad={markBox} fields={props.fields} optionGroups={props.optionGroups} includesError={errors[`${product.id}:includes`]} open={open} onToggle={toggle} />
      {extras.length > 0 && <QuietLine label={text(locale, "More photos", "صور أخرى")} help="catalog.product.photos" value={morePhotosCount(locale, extras.length)} open={open === "photos"} onToggle={() => toggle("photos")}>
        {open === "photos" && <MorePhotos businessId={businessId} pageId={pageId} locale={locale} product={product} photos={extras} types={props.photoTypes}
          onChange={(next) => { onEdit(); onChange(next); }} />}
      </QuietLine>}
      <QuietLine label={text(locale, "Product code", "رمز المنتج")} help="catalog.product.code" bad={Boolean(codeError)} value={product.productCode || text(locale, "Missing", "ناقص")} open={open === "code" || Boolean(codeError)} onToggle={() => toggle("code")}>
        <p className="mb-2 text-xs text-muted-foreground">{text(locale, "Filled in for you. You can leave it as it is.", "يُملأ تلقائيًا. يمكنك تركه كما هو.")}</p>
        <Input dir="ltr" maxLength={80} value={product.productCode} aria-label={text(locale, "Product code", "رمز المنتج")} aria-invalid={Boolean(codeError)} className="h-11" onChange={(event) => set({ productCode: event.target.value })} />
        {codeError && <p role="alert" className="mt-1 text-sm text-destructive">{codeError}</p>}
      </QuietLine>
      {props.place.count > 1 && <QuietLine label={text(locale, "Place in the list", "الترتيب في القائمة")} help="catalog.product.place" value={text(locale, `${props.place.at + 1} of ${props.place.count}`, `${props.place.at + 1} من ${props.place.count}`)} open={open === "place"} onToggle={() => toggle("place")}>
        <div data-help="catalog.product.place.moves" className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" size="touch" aria-label={text(locale, "Move up", "تحريك لأعلى")} disabled={props.place.at === 0 || saving} onClick={() => props.onMove(-1)}>{text(locale, "Up", "لأعلى")}</Button>
          <Button type="button" variant="outline" size="touch" aria-label={text(locale, "Move down", "تحريك لأسفل")} disabled={props.place.at >= props.place.count - 1 || saving} onClick={() => props.onMove(1)}>{text(locale, "Down", "لأسفل")}</Button>
        </div>
      </QuietLine>}
    </div>

    <div data-help="catalog.product.actions" className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
      <Button type="button" variant="ghost" size="touch" data-help="catalog.product.duplicate" disabled={saving} onClick={props.onDuplicate}>{text(locale, "Duplicate", "تكرار")}</Button>
      <Button type="button" variant="ghost" size="touch" data-help="catalog.product.delete" aria-haspopup="dialog" className="text-destructive hover:text-destructive" disabled={saving} onClick={() => setConfirmDelete(true)}>{text(locale, "Delete", "حذف")}</Button>
    </div>

    {words && <BottomSheet locale={locale} onClose={() => setWords(false)}>
      <SheetFrame locale={locale} title={text(locale, "Name, price and description", "الاسم والسعر والوصف")} onClose={() => setWords(false)} help="catalog.product.words.sheet" tour={<TourButton sub="catalog-product-words" />}
        footer={<Button type="button" size="touch-lg" data-help="catalog.product.words.done" className="w-full text-base font-semibold" onClick={() => setWords(false)}>{text(locale, "Done", "تم")}</Button>}>
        {([language, language === "en" ? "ar" : "en"] as const).map((lang) => <label key={lang} data-help="tour.words.name" className="grid gap-1 text-sm font-medium">{lang === "en" ? text(locale, "English title", "العنوان بالإنجليزية") : text(locale, "Arabic title", "العنوان بالعربية")}
          <Input dir={lang === "ar" ? "rtl" : "ltr"} data-help={`catalog.product.title.${lang}`} value={product.title[lang] ?? ""} maxLength={200} className="h-11" aria-invalid={Boolean(errors[`${product.id}:title.${lang}`])} autoFocus={Boolean(errors[`${product.id}:title.${lang}`])} onChange={(event) => set({ title: { ...product.title, [lang]: event.target.value } })} />
          {errors[`${product.id}:title.${lang}`] && <span className="font-normal text-destructive">{errors[`${product.id}:title.${lang}`]}</span>}
        </label>)}
        <label className="grid gap-1 text-sm font-medium">{text(locale, "Price (optional)", "السعر (اختياري)")}
          <span className="flex items-center gap-2">
            <Input data-help="catalog.product.price" inputMode="decimal" autoComplete="off" value={price} aria-invalid={Boolean(priceError)} className="h-11 tabular-nums" onChange={(event) => setPrice(plainBox(event.target))} />
            <span className="font-normal text-muted-foreground">{currency}</span>
          </span>
          {priceError && <span className="font-normal text-destructive">{priceError}</span>}
        </label>
        {([language, language === "en" ? "ar" : "en"] as const).map((lang) => <label key={lang} data-help="tour.words.description" className="grid gap-1 text-sm font-medium">{lang === "en" ? text(locale, "English description", "الوصف بالإنجليزية") : text(locale, "Arabic description", "الوصف بالعربية")}
          <Textarea dir={lang === "ar" ? "rtl" : "ltr"} value={product.description?.[lang] ?? ""} maxLength={2000} onChange={(event) => set({ description: { ...product.description, [lang]: event.target.value } })} />
        </label>)}
      </SheetFrame>
    </BottomSheet>}

    <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle className="break-words">{text(locale, `Delete ${title}?`, `هل تريد حذف «${title}»؟`)}</AlertDialogTitle><AlertDialogDescription>{props.unseenByGuests
        ? text(locale, "You can undo right after.", "يمكنك التراجع بعد الحذف مباشرة.")
        : props.mayPublish === false ? text(locale, "Guests still see it until it is published. You can undo right after.", "سيظل العملاء يرونه حتى يتم النشر. ويمكنك التراجع بعد الحذف مباشرة.")
        : text(locale, "Guests still see it until you publish. You can undo right after.", "سيظل العملاء يرونه حتى تنشر. ويمكنك التراجع بعد الحذف مباشرة.")}{props.offerNote && ` ${props.offerNote}`}{hosts.length > 0 && ` ${text(locale, `It is a choice on ${hosts.map((host) => nameOf(host, locale)).join(", ")}, which will no longer show it.`, `هو اختيار في ${hosts.map((host) => nameOf(host, locale)).join("، ")}، ولن يظهر فيه بعد الآن.`)}`}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter data-help="catalog.product.delete.confirm"><AlertDialogCancel>{text(locale, "Cancel", "إلغاء")}</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => { setConfirmDelete(false); props.onDelete(); }}>{text(locale, "Delete", "حذف")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={takingOut !== null} onOpenChange={(next) => { if (!next) setTakingOut(null); }}>
      <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"}><AlertDialogHeader><AlertDialogTitle className="break-words">{takingOut && text(locale, `Take ${title} out of ${categoryName(takingOut)}?`, `إخراج «${title}» من «${categoryName(takingOut)}»؟`)}</AlertDialogTitle>
        <AlertDialogDescription>{text(locale, "Customers won’t see it without a category.", "لن يراه العملاء بدون فئة.")}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>{text(locale, "Cancel", "إلغاء")}</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => { setTakingOut(null); set({ categoryIds: [] }); }}>{text(locale, "Take out", "أخرجه")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
