// Owns the two windows of the "flavours" screen: one joined item (its names, each flavour's name and price, taking a
// flavour out) and joining items the owner picks. The frame is the Products screen's. Excludes saving and the rules
// (menu-flavours.ts).
import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import type { CatalogDraft, CatalogProduct, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { BottomSheet, SheetFrame } from "@/apps/owner/screens/catalog/sheet-parts";
import { Chips, nameIt, NameBoxes, PriceBox, priceText, priceWords, readPrice, Tick } from "./menu-fields";
import { flavoursOf, sameChoices, sharedName, flavourGroup, type Edit, type Flavour } from "./menu-flavours";
import { itemsIn, other, say, type Lang } from "./menu-model";

const main = "h-[52px] w-full rounded-xl text-base font-semibold";

/** A joined item as it is, or as it would be once joined. */
export function JoinedSheet({ locale, language, item, onSave, onClose }: { locale: Lang; language: Lang; item: CatalogProduct; onSave: (edit: Edit) => void; onClose: () => void }) {
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [title, setTitle] = useState<Localized>(item.title);
  // each box edits one language, picked once, so emptying it does not bring the other one into it
  const [rows, setRows] = useState(() => flavoursOf(item).map((flavour, key) => ({ key, flavour, lang: flavour.name[locale] ? locale : other(locale), price: priceText(flavour.priceMinor), out: false })));
  const [problem, setProblem] = useState<"name" | "flavour" | "price" | null>(null);
  const change = (key: number, patch: Partial<(typeof rows)[number]>) => { setProblem(null); setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row))); };
  const kept = rows.filter((row) => !row.out);

  function save() {
    if (!title[language]?.trim()) { setProblem("name"); return; }
    if (rows.some((row) => !row.flavour.name[row.lang]?.trim())) { setProblem("flavour"); return; }
    if (rows.some((row) => readPrice(row.price) === undefined)) { setProblem("price"); return; }
    const made = (row: (typeof rows)[number]): Flavour => ({ ...row.flavour, priceMinor: readPrice(row.price) ?? null });
    onSave({ title, flavours: kept.map(made), out: rows.filter((row) => row.out).map(made) });
    onClose();
  }
  const why = problem === "name" ? nameIt(locale, language) : problem === "flavour" ? t("Every flavour needs a name.", "كل نكهة تحتاج إلى اسم.")
    : problem === "price" ? t("Type prices such as 75 or 12.50.", "اكتب أسعارًا مثل 75 أو 12.50.") : "";

  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={say(item.title, locale)} onClose={onClose}
        footer={<>
          {why && <p role="alert" className="text-sm text-destructive">{why}</p>}
          <Button type="button" className={main} data-save-joined onClick={save}>{t("Save", "حفظ")}</Button>
        </>}>
        <NameBoxes locale={locale} value={title} wrong={problem === "name" ? language : null} onChange={(next) => { setProblem(null); setTitle(next); }} />
        <ul className="grid gap-2">
          {rows.map((row) => {
            const name = say(row.flavour.name, locale);
            return (
              <li key={row.key} data-flavour={row.key} className="grid grid-cols-[minmax(0,1fr)_5.5rem_2.75rem] items-center gap-2">
                {row.out ? <span className="col-span-2 text-sm text-muted-foreground">{t(`${name}: its own item`, `${name}: صنف وحده`)}</span> : <>
                  <Input dir="auto" aria-label={t("Flavour", "النكهة")} maxLength={200} value={row.flavour.name[row.lang]} className="h-11 text-base"
                    onChange={(event) => change(row.key, { flavour: { ...row.flavour, name: { ...row.flavour.name, [row.lang]: event.target.value } } })} />
                  <PriceBox label={t("Price", "السعر")} value={row.price} onChange={(price) => change(row.key, { price })} wrong={problem === "price" && readPrice(row.price) === undefined} />
                </>}
                <Button type="button" variant={row.out ? "secondary" : "ghost"} size="touch-icon" data-take-out aria-pressed={row.out}
                  aria-label={row.out ? t(`Put ${name} back`, `أعد ${name}`) : t(`Make ${name} its own item`, `اجعل ${name} صنفًا وحده`)} onClick={() => change(row.key, { out: !row.out })}><X aria-hidden="true" /></Button>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">{kept.length < 2 ? t("With one flavour left, they are all separate items.", "إذا بقيت نكهة واحدة تصبح كلها أصنافًا منفصلة.") : t("Guests pick one flavour and pay its price.", "يختار العميل نكهة واحدة ويدفع سعرها.")}</p>
      </SheetFrame>
    </BottomSheet>
  );
}

/** Items the owner picks in one section, joined under one name. */
export function PickSheet({ locale, language, menu, onJoin, onClose }: { locale: Lang; language: Lang; menu: CatalogDraft; onJoin: (ids: string[], title: Localized) => void; onClose: () => void }) {
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const plain = (sectionId: string) => itemsIn(menu.products, sectionId).filter((product) => !flavourGroup(product));
  const sections = menu.categories.filter((section) => plain(section.id).length > 1);
  const [section, setSection] = useState(sections[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState<Localized | null>(null);
  const [problem, setProblem] = useState(false);
  const joinedAlready = menu.products.some(flavourGroup);
  const list = plain(section);
  const chosen = list.filter((product) => picked.includes(product.id));
  const title = typed ?? { en: sharedName(chosen, "en"), ar: sharedName(chosen, "ar") };

  function join() {
    // a name emptied here is asked for again, not filled from the other language
    const emptied = Boolean(sharedName(chosen, language)) && !title[language]?.trim();
    if (emptied || !(title.en.trim() || title.ar.trim())) { setProblem(true); return; }
    onJoin(chosen.map((product) => product.id), title);
    onClose();
  }

  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("Join items yourself", "ادمج أصنافًا بنفسك")} onClose={onClose}
        footer={sections.length > 0 && <>
          {problem && <p role="alert" className="text-sm text-destructive">{title.en.trim() || title.ar.trim() ? nameIt(locale, language) : t("Type the joined item's name.", "اكتب اسم الصنف المدمج.")}</p>}
          <Button type="button" className={main} disabled={chosen.length < 2} data-join onClick={join}>{chosen.length < 2 ? t("Tick two or more", "علّم صنفين أو أكثر") : t(`Join ${chosen.length} items`, `ادمج الأصناف (${chosen.length})`)}</Button>
        </>}>
        {!sections.length ? <p className="text-sm text-muted-foreground">{joinedAlready
          ? t("There are no two items left to join: some are joined already. Untick a joined item to pick its items again.", "لم يبقَ صنفان للدمج، فبعضها مدمج بالفعل. أزل العلامة عن صنف مدمج لتختار أصنافه من جديد.")
          : t("A section needs two items before they can be joined.", "يحتاج القسم إلى صنفين قبل دمجهما.")}</p> : <>
          {sections.length > 1 && <Chips label={t("Section", "القسم")} chosen={section} onChoose={(id) => { setSection(id); setPicked([]); setTyped(null); }} list={sections.map((entry) => ({ id: entry.id, name: say(entry.title, locale) }))} />}
          <ul className="grid">
            {list.map((product) => {
              const on = picked.includes(product.id);
              // different sizes or extras would be lost in one item, so only alike items go together
              const unlike = !on && chosen.length > 0 && !sameChoices(chosen[0]!, product);
              return (
                <li key={product.id}>
                  <button type="button" role="checkbox" aria-checked={on} disabled={unlike} data-pick={product.id}
                    onClick={() => { setProblem(false); setPicked((ids) => (on ? ids.filter((id) => id !== product.id) : [...ids, product.id])); }}
                    className="flex min-h-12 w-full items-center gap-3 border-b text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50">
                    <Tick on={on} />
                    <span className="grid min-w-0 flex-1"><span className="font-medium break-words"><bdi>{say(product.title, locale)}</bdi></span>{unlike && <span className="text-xs text-muted-foreground">{t("It has other choices", "له اختيارات مختلفة")}</span>}</span>
                    {product.priceMinor !== null && <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{priceWords(product.priceMinor)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {chosen.length > 1 && <>
            <span className="text-sm font-semibold">{t("Name of the one item", "اسم الصنف الواحد")}</span>
            <NameBoxes locale={locale} value={title} wrong={problem ? language : null} onChange={(next) => { setProblem(false); setTyped(next); }} />
          </>}
        </>}
      </SheetFrame>
    </BottomSheet>
  );
}
