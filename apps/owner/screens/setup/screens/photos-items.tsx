// Owns the items of one section with their photos ("Press + beside an item"): the screen's whole view without the reader, and
// what a section's tile opens with it. A photo can be changed, moved to another item or removed here. Also the window that
// picks an item, which "Which item is this?" uses too. Excludes saving (photos-job.ts).
import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, ImagePlus, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { ProductThumb } from "@/apps/owner/screens/catalog/product-row";
import { useSetup } from "../step";
import { SetupRow } from "./setup-row";
import { SetupSheet } from "./setup-sheet";
import { photoUrl } from "./menu-fields";
import { say } from "./menu-model";
import { putOnItem, type Job, type JobState } from "./photos-job";
import type { Section } from "./photos-model";
import { forgetUndo, movePhoto, removePhoto, undoPhoto } from "./photos-undo";

export const sectionName = (section: { title: Section["title"] }, locale: "en" | "ar") =>
  section.title ? say(section.title, locale) : locale === "en" ? "No section" : "بلا قسم";

export function PickItemSheet({ open, title, menu, sections, note, onPick, onClose }: {
  open: boolean; title: string; menu: CatalogDraft; sections: Section[]; note?: ((item: CatalogProduct) => string) | undefined;
  onPick: (id: string) => void; onClose: () => void;
}) {
  const { businessId, pageId, locale } = useSetup();
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const found = sections.flatMap((section) => section.items.map((item) => ({ item, section })))
    .filter(({ item }) => !wanted || `${item.title.en} ${item.title.ar}`.toLowerCase().includes(wanted));
  const close = () => { setSearch(""); onClose(); };
  return (
    <SetupSheet open={open} locale={locale} title={title} onClose={close}>
      <Input type="search" className="h-12 text-base" value={search} placeholder={locale === "en" ? "Search your items" : "ابحث في أصنافك"}
        aria-label={locale === "en" ? "Search your items" : "ابحث في أصنافك"} onChange={(event) => setSearch(event.target.value)} />
      <ul className="grid" data-pick-item={menu.products.length}>
        {found.map(({ item, section }) => (
          <li key={item.id} className="border-b last:border-b-0">
            <button type="button" data-pick={item.id} onClick={() => { setSearch(""); onPick(item.id); }} className="flex min-h-14 w-full items-center gap-3 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={item} className="size-11 rounded-xl" />
              <span className="grid min-w-0 flex-1">
                <span className="font-semibold break-words"><bdi>{say(item.title, locale)}</bdi></span>
                <span className="text-sm text-muted-foreground"><bdi>{note?.(item) || sectionName(section, locale)}</bdi></span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!found.length && <p className="text-sm text-muted-foreground">{locale === "en" ? "Nothing by that name." : "لا يوجد صنف بهذا الاسم."}</p>}
    </SetupSheet>
  );
}

/** A list the owner can switch to: a section, or one part of a big one. */
export type Tab = { id: string; name: string; items: CatalogProduct[] };
type Props = { menu: CatalogDraft; sections: Section[]; tabs: Tab[]; chosen: string; onChoose: (id: string) => void; job: Job; state: JobState };

// the items with no photo first, in the order found when the list was opened, so a row does not move as its photo is added
const orderOf = (tab: Tab | undefined) => ({ key: tab?.id ?? "", ids: [...(tab?.items ?? [])].sort((a, b) => Number(Boolean(a.imageAssetId)) - Number(Boolean(b.imageAssetId))).map((item) => item.id) });

export function ItemPhotos({ menu, sections, tabs, chosen, onChoose, job, state }: Props) {
  const { businessId, pageId, locale, ctx, model } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef("");
  const [changing, setChanging] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  // Undo is for what was just done here: leaving the list lets it go
  useEffect(() => () => forgetUndo(job), [job]);
  const tab = tabs.find((each) => each.id === chosen) ?? tabs[0];
  const [order, setOrder] = useState(() => orderOf(tab));
  if (tab && order.key !== tab.id) setOrder(orderOf(tab));
  if (!tab) return null;
  const place = (id: string) => { const at = order.ids.indexOf(id); return at < 0 ? order.ids.length : at; };
  const listed = [...tab.items].sort((a, b) => place(a.id) - place(b.id));
  const waiting = tab.items.filter((product) => !product.imageAssetId).length;

  const nameOf = (id: string) => { const found = menu.products.find((product) => product.id === id); return found ? say(found.title, locale) : ""; };
  const item = menu.products.find((product) => product.id === changing);
  const photos = item ? [item.imageAssetId, ...(item.details?.photos ?? []).map((photo) => photo.imageAssetId)].filter((id): id is string => Boolean(id)) : [];
  const photo = photos.find((id) => id === shown) ?? photos[0];
  const close = () => { setChanging(null); setShown(null); setMoving(false); };
  const pickFile = (id: string) => { target.current = id; input.current?.click(); };

  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden data-one-photo onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        const product = menu.products.find((each) => each.id === target.current);
        if (file && product) void putOnItem(job, ctx, product, file);
      }} />
      <div role="group" data-help="tour.setup.photos.tabs" aria-label={t("Sections", "الأقسام")} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5">
        {tabs.map((each) => (
          <button key={each.id} type="button" aria-pressed={each.id === tab.id} data-tab={each.id} onClick={() => onChoose(each.id)}
            ref={each.id === tab.id ? (node) => node?.scrollIntoView?.({ block: "nearest", inline: "nearest" }) : undefined}
            className={cn("min-h-11 shrink-0 rounded-xl px-4 text-sm font-medium whitespace-nowrap outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:scale-[0.97]",
              each.id === tab.id ? "bg-foreground text-background" : "bg-muted")}>
            <bdi>{each.name}</bdi>
          </button>
        ))}
      </div>
      {state.undo && (
        <div role="status" data-undo className="sticky top-2 z-10 flex items-center justify-between gap-3 rounded-xl bg-muted py-1 ps-3 pe-1 text-sm shadow-sm">
          <span className="min-w-0 break-words">{state.undo.kind === "moved"
            ? <>{t("Photo moved to ", "نقلنا الصورة إلى ")}<bdi>{nameOf(state.undo.itemId)}</bdi>.</>
            : <>{t("Photo removed from ", "حذفنا الصورة من ")}<bdi>{nameOf(state.undo.itemId)}</bdi>.</>}</span>
          <Button type="button" variant="ghost" size="touch" className="shrink-0 font-semibold" onClick={() => undoPhoto(job, ctx)}>{t("Undo", "تراجع")}</Button>
        </div>
      )}
      <p data-left className="text-sm text-muted-foreground">{waiting ? t(`${waiting} of ${tab.items.length} still need a photo`, `${waiting} من ${tab.items.length} بلا صورة`) : t("Every item has a photo.", "لكل صنف صورة.")}</p>
      <ul className="grid">
        {listed.map((product) => {
          const name = say(product.title, locale);
          const more = product.details?.photos?.length ?? 0;
          return (
            <li key={product.id} data-item={product.id} className="flex min-h-[60px] items-center gap-3 border-b py-1.5">
              <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-12 rounded-xl" />
              <span className="grid min-w-0 flex-1">
                <span className="font-semibold break-words"><bdi>{name}</bdi></span>
                {more > 0 && <span className="text-sm text-muted-foreground">{t(`${enCount(more, "more photo")}`, `و${arCount(more, ["صورة أخرى", "صورتان أخريان", "صور أخرى", "صورة أخرى"])}`)}</span>}
              </span>
              {state.busyItems.includes(product.id) ? (
                <span role="status" className="flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground"><Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />{t("Saving", "جارٍ الحفظ")}</span>
              ) : product.imageAssetId ? (
                <button type="button" data-change data-help="tour.setup.photos.change" aria-label={t(`Change the photo of ${name}`, `غيّر صورة «${name}»`)} onClick={() => setChanging(product.id)}
                  className="min-h-11 shrink-0 rounded-lg px-2 text-sm text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">{t("Change", "غيّر")}</button>
              ) : (
                <Button type="button" variant="outline" size="touch-icon" data-add data-help="tour.setup.photos.one" aria-label={t(`Add a photo of ${name}`, `أضف صورة «${name}»`)} onClick={() => pickFile(product.id)}><Plus aria-hidden="true" /></Button>
              )}
            </li>
          );
        })}
      </ul>

      <SetupSheet open={Boolean(item && photo) && !moving} locale={locale} title={item ? say(item.title, locale) : ""} onClose={close}>
        {item && photo && (
          <>
            <img src={photoUrl(ctx, photo, photo === item.imageAssetId ? item.imageContentType : null)} alt="" className="h-48 w-full rounded-2xl bg-muted object-cover" />
            {photos.length > 1 && (
              <div role="radiogroup" aria-label={t("Its photos", "صوره")} className="flex gap-2 overflow-x-auto p-0.5">
                {photos.map((id, index) => (
                  <button key={id} type="button" role="radio" aria-checked={id === photo} aria-label={t(`Photo ${index + 1}`, `الصورة ${index + 1}`)} onClick={() => setShown(id)}
                    className={cn("size-14 shrink-0 overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50", id === photo && "ring-2 ring-foreground")}>
                    <img src={photoUrl(ctx, id, id === item.imageAssetId ? item.imageContentType : null)} alt="" className="size-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            <div className="grid">
              <SetupRow testId="another-photo" icon={ImagePlus} title={t("Choose another photo", "اختر صورة أخرى")} onPress={() => { close(); pickFile(item.id); }} />
              <SetupRow testId="another-item" icon={ArrowLeftRight} title={t("It is another item", "هي لصنف آخر")} onPress={() => setMoving(true)} />
              <SetupRow testId="remove-photo" icon={Trash2} title={t("Remove this photo", "احذف هذه الصورة")} onPress={() => { removePhoto(job, ctx, item.id, photo); close(); }} />
            </div>
          </>
        )}
      </SetupSheet>
      <PickItemSheet open={moving && Boolean(item && photo)} title={t("Which item is it?", "أي صنف هو؟")} menu={menu}
        sections={sections.map((each) => ({ ...each, items: each.items.filter((product) => product.id !== changing) }))}
        note={(product) => (product.imageAssetId ? t("Has a photo: this one takes its place", "له صورة: هذه تحل محلها") : "")}
        onPick={(id) => { if (item && photo) movePhoto(job, ctx, item.id, id, photo, model); close(); }} onClose={close} />
    </>
  );
}
