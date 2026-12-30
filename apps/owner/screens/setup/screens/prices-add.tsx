// Owns the two windows the "prices" list opens: a new item (photo, both names, price, section, its choices; "Add and
// next"), and the menu pages the photos were taken of. What is typed for a new item is kept in this browser until it is
// added (prices-typed.ts). Excludes saving (the caller's `change`).
import { useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { groupSummary } from "@/apps/owner/screens/catalog/option-model";
import { OptionFlow } from "@/apps/owner/screens/catalog/option-flow";
import { BottomSheet, SheetFrame } from "@/apps/owner/screens/catalog/sheet-parts";
import { PhotoPicker } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { subscribeUploads, uploadsInFlight } from "@/apps/owner/screens/live-editor/fresh-uploads";
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { useSetup } from "../step";
import { usePlanFeatures } from "@/apps/owner/plan-features";
import { Chips, PriceBox, nameIt, readPrice } from "./menu-fields";
import { named, newItem, newSection, other, say, type Lang } from "./menu-model";
import { highestPrice, tooHigh } from "./prices-model";
import type { TypedState } from "./prices-typed";

const main = "h-[52px] w-full rounded-xl text-base font-semibold";

type AddProps = {
  menu: CatalogDraft; language: Lang; currency: string; typed: TypedState;
  /** The section whose tab is open. */
  sectionId: string;
  onChange: (change: (draft: CatalogDraft) => CatalogDraft) => void;
  onClose: () => void;
};

export function AddSheet({ menu, language, currency, typed, sectionId, onChange, onClose }: AddProps) {
  const { businessId, pageId, locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const draft = typed.add;
  const limit = usePlanFeatures(businessId)?.itemLimit ?? CATALOG_PRODUCT_LIMIT;
  const [flow, setFlow] = useState<{ groupId?: string | undefined } | null>(() => (typed.group?.at === "add" ? { groupId: typed.group.groupId } : null));
  const [problem, setProblem] = useState<"name" | "price" | "high" | "section" | "full" | null>(null);
  const [added, setAdded] = useState("");
  const uploads = useSyncExternalStore(subscribeUploads, uploadsInFlight, () => 0);
  const boxes = useRef<HTMLDivElement>(null);
  const chosen = draft.sectionId === "new" || menu.categories.some((each) => each.id === draft.sectionId) ? draft.sectionId!
    : menu.categories.find((each) => each.id === sectionId)?.id ?? menu.categories[0]?.id ?? "new";
  const making = chosen === "new";
  const name = (draft[language] || draft[other(language)]).trim();
  const set = (patch: Parameters<TypedState["typeAdd"]>[0]) => { setProblem(null); typed.typeAdd(patch); };
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;

  function add() {
    const priceMinor = readPrice(draft.price);
    // the page's own language is required
    if (!draft[language].trim()) { setProblem("name"); boxes.current?.querySelector<HTMLInputElement>(`input[data-name="${language}"]`)?.focus(); return; }
    if (priceMinor === undefined) { setProblem("price"); return; }
    if (tooHigh(draft.price)) { setProblem("high"); return; }
    if (making && !(language === "en" ? draft.sectionEn : draft.sectionAr).trim()) { setProblem("section"); return; }
    if (menu.products.length >= limit) { setProblem("full"); return; }
    const fresh = making ? newSection(named(draft.sectionEn, draft.sectionAr, language)) : null;
    const into = fresh?.id ?? chosen;
    const item = {
      ...newItem({ en: draft.en.trim(), ar: draft.ar.trim() }, into, priceMinor, menu.products),
      options: draft.options,
      ...(draft.imageAssetId ? { imageAssetId: draft.imageAssetId, imageContentType: draft.imageContentType ?? null } : {}),
    };
    onChange((latest) => ({
      ...latest,
      categories: fresh && !latest.categories.some((each) => each.id === fresh.id) ? [...latest.categories, fresh] : latest.categories,
      products: latest.products.some((each) => each.id === item.id) ? latest.products : [...latest.products, item],
    }));
    setAdded(say(item.title, locale));
    typed.clearAdd({ sectionId: into });
    boxes.current?.querySelector<HTMLInputElement>("input[data-name]")?.focus();
  }

  const why = problem === "name" ? nameIt(locale, language)
    : problem === "price" ? t("Type a price such as 75 or 12.50.", "اكتب سعرًا مثل 75 أو 12.50.")
    : problem === "high" ? highestPrice(locale)
    : problem === "section" ? t("Type the section's name.", "اكتب اسم القسم.")
    : problem === "full" ? t(`Your menu holds up to ${limit} items.`, `تتسع القائمة لـ${limit} صنف.`) : "";
  const nameBox = (lang: Lang) => (
    <label key={lang} className="grid gap-0.5 text-xs text-muted-foreground">
      {lang === "en" ? t("Name in English", "الاسم بالإنجليزية") : t("Name in Arabic", "الاسم بالعربية")}
      <Input dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} data-name={lang} maxLength={200} value={draft[lang]} className="h-11 text-base text-foreground"
        {...(problem === "name" && lang === language ? { "aria-invalid": true } : {})} onChange={(event) => set({ [lang]: event.target.value })} />
    </label>
  );

  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("New item", "صنف جديد")} onClose={onClose}
        footer={<>
          {uploads > 0 && <p role="status" className="text-sm text-muted-foreground">{t("Wait for the photo to finish uploading.", "انتظر حتى ينتهي رفع الصورة.")}</p>}
          {why && <p role="alert" className="text-sm text-destructive">{why}</p>}
          {added && !why && <p role="status" className="truncate text-sm text-muted-foreground">{t(`Added ${added}. Type the next one.`, `أضفنا «${added}». اكتب التالي.`)}</p>}
          <Button type="button" className={main} data-add-item disabled={uploads > 0} onClick={add}>{t("Add and next", "أضف وانتقل للتالي")}</Button>
        </>}>
        <div ref={boxes} className="contents">
          <PhotoPicker ctx={{ businessId, pageId, locale }} slot="catalog" look="tile" removable label={t("Photo", "الصورة")} alt={name}
            image={draft.imageAssetId ? { src: "", alt: name, mediaAssetId: draft.imageAssetId, ...(draft.imageContentType ? { mediaContentType: draft.imageContentType } : {}) } : null}
            onChange={(image) => typed.typeAdd({ imageAssetId: image.mediaAssetId ?? null, imageContentType: image.mediaContentType ?? null })}
            beside={<>{nameBox(locale)}{nameBox(other(locale))}</>} />
          <label className="grid gap-1 text-sm font-medium">{t(`Price (${currency})`, `السعر (${currency})`)}
            <PriceBox label={t("Price", "السعر")} value={draft.price} wrong={problem === "price"} className="h-12 text-start" onChange={(price) => set({ price })} />
          </label>
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium">{t("Section", "القسم")}</span>
          <Chips label={t("Section", "القسم")} chosen={chosen} onChoose={(id) => set({ sectionId: id })}
            list={[...menu.categories.map((each) => ({ id: each.id, name: say(each.title, locale) })), { id: "new", name: t("New section", "قسم جديد") }]} />
          {making && ([locale, other(locale)] as const).map((lang) => (
            <Input key={lang} dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} maxLength={200} className="h-11 text-base" data-section-name={lang}
              aria-label={lang === "en" ? t("Section name in English", "اسم القسم بالإنجليزية") : t("Section name in Arabic", "اسم القسم بالعربية")}
              placeholder={lang === "en" ? "New section in English" : "القسم الجديد بالعربية"} value={lang === "en" ? draft.sectionEn : draft.sectionAr}
              {...(problem === "section" && lang === language ? { "aria-invalid": true } : {})}
              onChange={(event) => set(lang === "en" ? { sectionEn: event.target.value } : { sectionAr: event.target.value })} />
          ))}
        </div>
        <div className="grid">
          {draft.options.map((group) => (
            <div key={group.id} className="flex items-center gap-2 border-b py-2">
              <span className="grid min-w-0 flex-1"><span dir="auto" className="text-sm font-semibold break-words">{say(group.title, locale)}</span><span className="text-xs text-muted-foreground">{groupSummary(group, menu.products, locale)}</span></span>
              <Button type="button" variant="ghost" size="touch" className="shrink-0 font-semibold" onClick={() => setFlow({ groupId: group.id })}>{t("Edit", "تعديل")}<Next aria-hidden="true" /></Button>
            </div>
          ))}
          <Button type="button" variant="secondary" size="touch" data-add-options className="mt-2 h-auto min-h-12 w-full rounded-xl py-2 text-base font-semibold whitespace-normal" onClick={() => setFlow({})}>
            <Plus aria-hidden="true" />{t("Add options, extras or items", "أضف خيارات أو إضافات أو أصنافًا")}
          </Button>
        </div>
      </SheetFrame>
      {flow && <OptionFlow businessId={businessId} pageId={pageId} locale={locale} pageLanguage={language} currency={currency} itemId="" itemName={name} products={menu.products}
        options={draft.options} groupId={flow.groupId} onChange={(options) => typed.typeAdd({ options })} onClose={() => { typed.holdGroup("add", flow.groupId, null); setFlow(null); }}
        held={typed.group?.at === "add" && typed.group.groupId === flow.groupId ? typed.group.held : undefined} onHold={(held) => typed.holdGroup("add", flow.groupId, held)} />}
    </BottomSheet>
  );
}

/** The menu photos of this visit, to check a price against. */
export function PagesSheet({ pages, onClose }: { pages: string[]; onClose: () => void }) {
  const { locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("Your menu pages", "صفحات قائمتك")} onClose={onClose}
        footer={<Button type="button" className={main} onClick={onClose}>{t("Done", "تم")}</Button>}>
        {pages.map((url, index) => <img key={url} src={url} alt={t(`Menu page ${index + 1}`, `صفحة القائمة ${index + 1}`)} className="w-full rounded-xl border" />)}
      </SheetFrame>
    </BottomSheet>
  );
}
