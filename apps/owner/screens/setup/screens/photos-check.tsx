// Owns "Which item is this?": one unsure photo at a time, large, with the items it may be, the model's pick already ticked,
// "another item", "type what it is" and "not on the menu". An item with flavours then asks which, and a flavour that has a
// photo asks which photo to keep, as today's check does (owner decisions 2026-12-21 and 2026-12-22). Nothing is saved
// before the main button. Excludes saving (photos-job.ts).
import { useEffect, useState } from "react";
import { Ban, Search, Type } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { ProductThumb } from "@/apps/owner/screens/catalog/product-row";
import { threeOf } from "../../onboarding/media-placement";
import { useSetup, useStepFrame } from "../step";
import { photoUrl, Tick } from "./menu-fields";
import { say, type Lang } from "./menu-model";
import { SetupRow } from "./setup-row";
import { SetupSheet } from "./setup-sheet";
import { confirmPick, decideLater, keepForGallery, typeItem, type CheckItem, type Job } from "./photos-job";
import { PickItemSheet, sectionName } from "./photos-items";
import { flavoursOf, type Section } from "./photos-model";

/** The address of a picked file, for showing it; "" where the browser cannot make one. */
function useFileUrl(file: File): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return url;
}

type Props = { item: CheckItem; number: number; total: number; menu: CatalogDraft; sections: Section[]; language: Lang; job: Job; onClose: () => void };

export function PhotoQuestion({ item, number, total, menu, sections, language, job, onClose }: Props) {
  const { businessId, pageId, locale, ctx, model, update } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const flavourOnly = item.flavourOnly;
  const guess = flavourOnly?.itemId ?? item.extraFor ?? item.suggested;
  const guessFlavour = (id: string | undefined) => (id && id === guess && item.flavourGuess !== undefined ? item.flavourGuess : undefined);
  const [itemId, setItemId] = useState(guess);
  const [flavour, setFlavour] = useState(() => guessFlavour(guess));
  const [useNew, setUseNew] = useState(false);
  const [open, setOpen] = useState<"other" | "type" | null>(null);
  const [name, setName] = useState("");
  const [into, setInto] = useState(item.sectionId);
  const url = useFileUrl(item.file);

  const chosen = menu.products.find((product) => product.id === itemId);
  const flavours = flavoursOf(chosen, locale);
  const asksFlavour = flavours.length >= 2;
  // the flavour's own photo, when it has one: the owner keeps it, unless they pick this one
  const value: unknown = asksFlavour && flavour !== undefined ? chosen?.options.find((option) => option.id === "flavour")?.values[flavour] : undefined;
  const own = value && typeof value === "object" && "imageAssetId" in value ? (value as { imageAssetId?: string }).imageAssetId : undefined;
  const current = own && own !== flavourOnly?.assetId ? own : undefined;

  const here = sections.find((section) => section.id === item.sectionId)?.items ?? menu.products;
  const titleOf = (id: string) => say(menu.products.find((product) => product.id === id)?.title, locale);
  const known = item.candidates.filter((candidate) => menu.products.some((product) => product.id === candidate.id));
  const three = threeOf(known, here.map((product) => ({ id: product.id, title: say(product.title, locale) }))).slice(0, 3).map((candidate) => candidate.id);
  const ids = flavourOnly ? [] : itemId && !three.includes(itemId) ? [itemId, ...three.slice(0, 2)] : three;

  const pick = (id: string) => { setItemId(id); setFlavour(guessFlavour(id)); setUseNew(false); };

  useStepFrame({
    primary: t("Yes, it is this one", "نعم، هو هذا"),
    disabled: !chosen || (Boolean(flavourOnly) && flavour === undefined),
    skip: flavourOnly ? t("Skip", "تخطَّ") : t("Decide later", "قرّر لاحقًا"),
    onSkip: () => { if (flavourOnly) job.set((state) => ({ picks: state.picks.filter((entry) => entry.id !== item.id) })); else decideLater(job, item.id); },
    onBack: onClose,
    onPrimary: () => {
      if (chosen) confirmPick(job, ctx, item, chosen.id, asksFlavour ? flavour : undefined, current ? (useNew ? "replace" : "keep") : undefined);
      window.scrollTo?.(0, 0);
      return false;
    },
  });

  return (
    <div className="grid gap-2" data-photo-question={item.id}>
      <h1 className="text-2xl font-semibold">{flavourOnly ? t(`Which flavour of ${titleOf(flavourOnly.itemId)}?`, `أي نكهة من «${titleOf(flavourOnly.itemId)}»؟`) : t("Which item is this?", "أي صنف هذا؟")}</h1>
      <p className="text-sm text-muted-foreground">{t(`Photo ${number} of ${total} we are not sure of.`, `الصورة ${number} من ${total} غير المؤكدة.`)}</p>
      {item.unsaved && <p role="alert" className="text-sm text-destructive">{t("That did not save. Press again.", "لم يُحفظ ذلك. اضغط مرة أخرى.")}</p>}
      {!current && <div className="h-52 overflow-hidden rounded-2xl bg-muted">{url && <img src={url} alt={t("Your photo", "صورتك")} className="size-full object-cover" />}</div>}

      {ids.length > 0 && (
        <div role="radiogroup" data-help="tour.setup.photos.which" aria-label={t("Items", "الأصناف")} className="grid gap-2">
          {ids.map((id) => {
            const product = menu.products.find((each) => each.id === id)!;
            const on = id === itemId;
            const note = id === item.extraFor ? t("It has a photo already. This is one more.", "له صورة بالفعل، وهذه صورة إضافية.") : id === item.suggested ? t("Our best guess", "الأقرب في رأينا") : "";
            return (
              <button key={id} type="button" role="radio" aria-checked={on} data-choice={id} onClick={() => pick(id)}
                className={cn("flex min-h-14 items-center gap-3 rounded-xl border px-2 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50", on && "border-foreground ring-1 ring-foreground")}>
                <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-10 rounded-lg" />
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold break-words"><bdi>{say(product.title, locale)}</bdi></span>
                  {note && <span className="text-sm text-muted-foreground">{note}</span>}
                </span>
                <Tick on={on} />
              </button>
            );
          })}
        </div>
      )}

      {asksFlavour && (
        <div role="radiogroup" aria-label={t("Which flavour?", "أي نكهة؟")} className="grid gap-2">
          {!flavourOnly && <h2 className="text-[15px] font-semibold">{t("Which flavour?", "أي نكهة؟")}</h2>}
          <div className="flex flex-wrap gap-2">
            {flavours.map((label, index) => (
              <button key={index} type="button" role="radio" aria-checked={flavour === index} onClick={() => { setFlavour(flavour === index ? undefined : index); setUseNew(false); }}
                className={cn("min-h-11 rounded-xl px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", flavour === index ? "bg-foreground text-background" : "bg-muted")}>
                <bdi>{label}</bdi>
              </button>
            ))}
          </div>
        </div>
      )}

      {current && (
        <div role="radiogroup" aria-label={t("Which photo should this flavour show?", "أي صورة تظهر لهذه النكهة؟")} className="grid gap-2" data-keep-which>
          <h2 className="text-[15px] font-semibold">{t("Which photo should this flavour show?", "أي صورة تظهر لهذه النكهة؟")}</h2>
          <div className="grid grid-cols-2 gap-2">
            {[{ on: !useNew, src: photoUrl(ctx, current, null), label: t("The one it has", "الحالية"), press: () => setUseNew(false) }, { on: useNew, src: url, label: t("This one", "هذه"), press: () => setUseNew(true) }].map((tile) => (
              <button key={tile.label} type="button" role="radio" aria-checked={tile.on} onClick={tile.press}
                className={cn("grid gap-1 rounded-xl border p-1.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", tile.on && "border-foreground ring-1 ring-foreground")}>
                <img src={tile.src} alt="" className="aspect-[3/2] w-full rounded-lg bg-muted object-cover" />
                {tile.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!flavourOnly && (
        <div className="grid">
          <SetupRow testId="other-item" help="tour.setup.photos.other" icon={Search} title={t("Another item", "صنف آخر")} onPress={() => setOpen("other")} />
          <SetupRow testId="type-item" help="tour.setup.photos.type" icon={Type} title={t("Type what it is", "اكتب ما هو")} sub={t("We add it to the menu", "نضيفه إلى القائمة")} onPress={() => setOpen("type")} />
          <SetupRow testId="not-on-menu" help="tour.setup.photos.not" icon={Ban} title={t("Not on the menu", "ليس في القائمة")} sub={t("Keep it for your gallery", "نحتفظ بها في معرض الصور")}
            onPress={() => keepForGallery(job, ctx, item, model, update)} />
        </div>
      )}

      <PickItemSheet open={open === "other"} title={t("Another item", "صنف آخر")} menu={menu}
        sections={[...sections.filter((section) => section.id === item.sectionId), ...sections.filter((section) => section.id !== item.sectionId)]}
        onPick={(id) => { pick(id); setOpen(null); }} onClose={() => setOpen(null)} />
      <SetupSheet open={open === "type"} locale={locale} title={t("Type what it is", "اكتب ما هو")} onClose={() => setOpen(null)}>
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); if (name.trim()) { setOpen(null); typeItem(job, ctx, item, name, into, language); } }}>
          <label className="grid gap-1 text-sm font-medium">
            {t("Item name", "اسم الصنف")}
            <Input autoFocus dir="auto" className="h-12 text-base" maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          {sections.length > 1 && (
            <div role="radiogroup" aria-label={t("Section", "القسم")} className="flex flex-wrap gap-2">
              {sections.map((section) => (
                <button key={section.id} type="button" role="radio" aria-checked={into === section.id} onClick={() => setInto(section.id)}
                  className={cn("min-h-11 rounded-xl px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", into === section.id ? "bg-foreground text-background" : "bg-muted")}>
                  <bdi>{sectionName(section, locale)}</bdi>
                </button>
              ))}
            </div>
          )}
          <p className="text-sm text-muted-foreground">{t("Guests don’t see it until you type its price in “Names and prices”.", "لا يراه العملاء حتى تكتب سعره في «الأسماء والأسعار».")}</p>
          <Button type="submit" size="touch" className="h-[52px] rounded-xl text-base font-semibold" disabled={!name.trim()}>{t("Add it", "أضفه")}</Button>
        </form>
      </SetupSheet>
    </div>
  );
}
