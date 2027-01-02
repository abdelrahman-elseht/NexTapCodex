// Owns the windows of the "sections" screen: one section (both names, photo, place, merge, delete), a new item typed by
// hand, a pasted list, the common items of a ready section, and a menu page that was not clear. The bottom window and its
// frame are the Products screen's; the section photo is the page editor's. Excludes saving (the caller's `onChange`).
import type { Anchor } from "@/apps/owner/help/anchors";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { ArrowDown, ArrowUp, Camera, ChevronRight, ChevronsRight, Keyboard, Merge, Plus, Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogCategory, CatalogDraft, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { BottomSheet, SheetFrame } from "@/apps/owner/screens/catalog/sheet-parts";
import { CategoryPhotoField } from "@/apps/owner/screens/live-editor/editors/category-photo-field";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { SetupRow } from "./setup-row";
import { Chips, nameIt, NameBoxes, PriceBox, readPrice, Tick } from "./menu-fields";
import { addList, findSection, itemsIn, named, newItem, newSection, namesOf, putSection, readPaste, removeSection, say, type Lang } from "./menu-model";
import type { ReadySection } from "./menu-lists";

type Change = (change: (draft: CatalogDraft) => CatalogDraft) => void;
type Base = { ctx: EditorContext; language: Lang; menu: CatalogDraft; onChange: Change; onClose: () => void };

const words = (locale: Lang) => (en: string, ar: string) => (locale === "en" ? en : ar);
const items = (locale: Lang, n: number) => (locale === "en" ? enCount(n, "item") : arCount(n, ["صنف واحد", "صنفان", "أصناف", "صنفًا"]));
const main = "h-[52px] w-full rounded-xl text-base font-semibold";

/** Said under a section's name that another section has too; it can still be saved. */
function SameName({ locale }: { locale: Lang }) {
  return <p role="status" data-same-name className="text-sm text-amber-700">{locale === "en" ? "Another section already has this name." : "يوجد قسم آخر بنفس الاسم."}</p>;
}

/**
 * One section; `section` null makes a new one. Close, Escape and a press outside save what is typed: nothing typed is lost.
 * `keep` is handed the same save, for the frame to call when the page is hidden; `onGone` hears of a merge or a delete.
 */
export function SectionSheet({ ctx, language, menu, onChange, onClose, section, keep, onGone }: Base & { section: CatalogCategory | null; keep: MutableRefObject<(() => void) | null>; onGone: (section: CatalogCategory) => void }) {
  const { locale } = ctx;
  const t = words(locale);
  const [value, setValue] = useState<CatalogCategory>(() => section ?? newSection({ en: "", ar: "" }));
  const from = section ? menu.categories.findIndex((entry) => entry.id === section.id) : menu.categories.length;
  const [at, setAt] = useState(from);
  const [wrong, setWrong] = useState(false);
  const [going, setGoing] = useState<"merge" | "delete" | null>(null);
  const [into, setInto] = useState<string | null>(null);
  const others = menu.categories.filter((entry) => entry.id !== value.id);
  const count = others.length + 1;
  const held = itemsIn(menu.products, value.id);
  const holds = held.length;
  // An item also in another section stays there when this one is deleted.
  const onlyHere = held.filter((product) => product.categoryIds!.every((id) => id === value.id)).length;

  const typed = Boolean(value.title.en?.trim() || value.title.ar?.trim());
  const worth = section ? at !== from || JSON.stringify(value) !== JSON.stringify(section) : typed;
  /** A name emptied in the page's language keeps the one it had. */
  function write() {
    const own = section && !value.title[language]?.trim() ? { ...value.title, [language]: section.title[language] } : value.title;
    const saved = { ...value, title: named(own.en ?? "", own.ar ?? "", language) };
    onChange((draft) => putSection(draft, saved, at));
  }
  function save() {
    if (section ? !value.title[language]?.trim() : !typed) { setWrong(true); return; }
    write();
    onClose();
  }
  function close() {
    if (worth) write();
    onClose();
  }
  keep.current = () => { if (worth) write(); };
  useEffect(() => () => { keep.current = null; }, [keep]);
  function gone(target: string | null, merge = false) {
    onGone(section ?? value);
    onChange((draft) => removeSection(draft, value.id, target, merge));
    onClose();
  }

  return (
    <BottomSheet locale={locale} onClose={close}>
      <SheetFrame locale={locale} title={section ? say(section.title, locale) : t("New section", "قسم جديد")} onClose={close}
        footer={<>
          {wrong && <p role="alert" className="text-sm text-destructive">{section && typed ? nameIt(locale, language) : t("Type the section's name.", "اكتب اسم القسم.")}</p>}
          <Button type="button" className={main} data-save-section onClick={save}>{t("Save", "حفظ")}</Button>
        </>}>
        <NameBoxes locale={locale} value={value.title} wrong={wrong ? (section ? language : locale) : null} onChange={(title: Localized) => { setWrong(false); setValue({ ...value, title }); }} />
        {findSection(others, value.title) && <SameName locale={locale} />}
        <CategoryPhotoField ctx={ctx} category={value} onChange={setValue} />
        {count > 1 && (
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">{t(`Place · ${at + 1} of ${count}`, `الترتيب · ${at + 1} من ${count}`)}</span>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" size="touch" disabled={at === 0} onClick={() => setAt(at - 1)}><ArrowUp aria-hidden="true" />{t("Up", "لأعلى")}</Button>
              <Button type="button" variant="secondary" size="touch" disabled={at >= count - 1} onClick={() => setAt(at + 1)}><ArrowDown aria-hidden="true" />{t("Down", "لأسفل")}</Button>
            </div>
          </div>
        )}
        {section && <div>
          {others.length > 0 && <SetupRow icon={Merge} testId="merge" title={t("Merge into another section", "ادمجه في قسم آخر")} open={going === "merge"} onPress={() => { setInto(null); setGoing(going === "merge" ? null : "merge"); }}>
            <Chips label={t("Merge into", "ادمج في")} chosen={into} onChoose={setInto} list={others.map((entry) => ({ id: entry.id, name: say(entry.title, locale) }))} />
            <Button type="button" size="touch" disabled={!into} data-merge-yes onClick={() => gone(into, true)}>{t("Move items and merge", "انقل الأصناف وادمج")}</Button>
          </SetupRow>}
          <SetupRow icon={Trash2} testId="delete" title={t("Delete section", "احذف القسم")} sub={onlyHere ? t("We ask where its items go", "نسألك أين تذهب أصنافه") : holds ? t("Its items stay in their other sections", "تبقى أصنافه في أقسامها الأخرى") : t("It has no items", "لا أصناف فيه")}
            open={going === "delete"} onPress={() => { setInto(null); setGoing(going === "delete" ? null : "delete"); }}>
            {!onlyHere ? <Button type="button" variant="destructive" size="touch" data-delete-yes onClick={() => gone(null)}>{t("Delete", "احذف")}</Button>
              : !others.length ? <p className="text-sm text-muted-foreground">{t("Add another section first, to move its items there.", "أضف قسمًا آخر أولًا لتنقل أصنافه إليه.")}</p>
              : <>
                <p className="text-sm font-medium">{t(onlyHere === 1 ? "Where does its 1 item go?" : `Where do its ${items(locale, onlyHere)} go?`, `أين تذهب أصنافه (${items(locale, onlyHere)})؟`)}</p>
                <Chips label={t("Move the items to", "انقل الأصناف إلى")} chosen={into} onChoose={setInto} list={others.map((entry) => ({ id: entry.id, name: say(entry.title, locale) }))} />
                <Button type="button" variant="destructive" size="touch" disabled={!into} data-delete-yes onClick={() => gone(into)}>{t("Move and delete", "انقل واحذف")}</Button>
              </>}
          </SetupRow>
        </div>}
      </SheetFrame>
    </BottomSheet>
  );
}

/** Items typed one after another. */
export function ItemSheet({ ctx, language, menu, onChange, onClose, currency }: Base & { currency: string }) {
  const { locale } = ctx;
  const t = words(locale);
  const [title, setTitle] = useState<Localized>({ en: "", ar: "" });
  const [price, setPrice] = useState("");
  const [chosen, setChosen] = useState<string | null>(menu.categories[0]?.id ?? null);
  const [section, setSection] = useState<Localized>({ en: "", ar: "" });
  const [problem, setProblem] = useState<"name" | "price" | "section" | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const boxes = useRef<HTMLDivElement>(null);
  const making = !menu.categories.length || chosen === "new";

  function add() {
    const minor = readPrice(price);
    if (!(title.en.trim() || title.ar.trim())) { setProblem("name"); return; }
    if (minor === undefined) { setProblem("price"); return; }
    if (making && !(section.en.trim() || section.ar.trim())) { setProblem("section"); return; }
    const fresh = making ? newSection(named(section.en, section.ar, language)) : null;
    const into = fresh?.id ?? chosen ?? menu.categories[0]!.id;
    const item = newItem(named(title.en, title.ar, language), into, minor, menu.products);
    onChange((draft) => ({
      ...draft,
      categories: fresh && !draft.categories.some((each) => each.id === fresh.id) ? [...draft.categories, fresh] : draft.categories,
      products: draft.products.some((each) => each.id === item.id) ? draft.products : [...draft.products, item],
    }));
    setAdded((list) => [...list, say(item.title, locale)]);
    setTitle({ en: "", ar: "" }); setPrice(""); setChosen(into); setSection({ en: "", ar: "" }); setProblem(null);
    boxes.current?.querySelector<HTMLInputElement>("input")?.focus();
  }

  const why = problem === "name" ? t("Type the item's name.", "اكتب اسم الصنف.")
    : problem === "price" ? t("Type a price such as 75 or 12.50.", "اكتب سعرًا مثل 75 أو 12.50.")
    : problem === "section" ? t("Type the section's name.", "اكتب اسم القسم.") : "";

  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("New item", "صنف جديد")} onClose={onClose}
        footer={<>
          {why && <p role="alert" className="text-sm text-destructive">{why}</p>}
          {added.length > 0 && <p role="status" className="truncate text-sm text-muted-foreground">{t(`Added: ${added.at(-1)} · ${added.length} so far`, `أُضيف: ${added.at(-1)} · المضاف: ${added.length}`)}</p>}
          <Button type="button" className={main} data-add-item onClick={add}>{t("Add and next", "أضف وانتقل للتالي")}</Button>
        </>}>
        <div ref={boxes} className="grid gap-3">
          <NameBoxes locale={locale} value={title} wrong={problem === "name" ? locale : null} onChange={(next) => { setProblem(null); setTitle(next); }} />
          <label className="grid gap-1 text-sm font-medium">{t(`Price (${currency})`, `السعر (${currency})`)}
            <PriceBox label={t("Price", "السعر")} value={price} wrong={problem === "price"} className="h-12 text-start" onChange={(next) => { setProblem(null); setPrice(next); }} />
          </label>
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium">{t("Section", "القسم")}</span>
          {menu.categories.length > 0 && <Chips label={t("Section", "القسم")} chosen={chosen} onChoose={(id) => { setProblem(null); setChosen(id); }}
            list={[...menu.categories.map((entry) => ({ id: entry.id, name: say(entry.title, locale) })), { id: "new", name: t("New section", "قسم جديد") }]} />}
          {making && <NameBoxes locale={locale} value={section} wrong={problem === "section" ? locale : null} onChange={(next) => { setProblem(null); setSection(next); }} />}
          {making && findSection(menu.categories, section) && <SameName locale={locale} />}
        </div>
      </SheetFrame>
    </BottomSheet>
  );
}

/** A list pasted from a sheet or notes. */
export function PasteSheet({ ctx, language, menu, onChange, onClose }: Base) {
  const { locale } = ctx;
  const t = words(locale);
  const [text, setText] = useState("");
  /** Lines with no price the owner takes as items. */
  const [asItems, setAsItems] = useState<ReadonlySet<string>>(() => new Set());
  const plain = useMemo(() => readPaste(text), [text]);
  // only a line that still has nothing under it stays chosen: items typed under it later make it a section again
  const list = useMemo(() => readPaste(text, new Set(plain.empty.filter((name) => asItems.has(name)))), [text, plain, asItems]);
  // a heading with nothing under it that the menu does not have already would be dropped without a word
  const leftOut = plain.empty.filter((name) => !findSection(menu.categories, namesOf(name, "section", language)));
  const sections = new Set(list.items.map((entry) => entry.section)).size;
  const toggle = (name: string) => setAsItems((now) => { const next = new Set(now); if (!next.delete(name)) next.add(name); return next; });
  function add() {
    // made once, so the same items are added when the save is made again on a newer menu
    const made = addList(menu, list.items, language);
    const sections = made.categories.filter((entry) => !menu.categories.includes(entry));
    const products = made.products.filter((product) => !menu.products.includes(product));
    onChange((draft) => ({
      ...draft,
      categories: [...draft.categories, ...sections.filter((entry) => !draft.categories.some((each) => each.id === entry.id))],
      products: [...draft.products, ...products.filter((product) => !draft.products.some((each) => each.id === product.id))],
    }));
    onClose();
  }
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("Paste a list", "الصق قائمة")} onClose={onClose}
        footer={<>
          {leftOut.length > 0 && (
            <div className="grid max-h-40 gap-1 overflow-y-auto rounded-xl bg-muted p-3" data-left-out>
              <p role="status" className="text-sm">{leftOut.every((name) => asItems.has(name))
                ? t("Added with no price. Guests don’t see them until they have one:", "ستُضاف بلا سعر، ولا يظهر للعملاء صنف منها قبل كتابة سعره:")
                : t("Not added: a line with no price is a section's name, and nothing is under these.", "لم تُضف: السطر الذي بلا سعر هو اسم قسم، ولا يوجد تحت هذه أصناف.")}</p>
              {leftOut.map((name) => (
                <button key={name} type="button" role="checkbox" aria-checked={asItems.has(name)} data-left-line={name} onClick={() => toggle(name)}
                  className="flex min-h-11 items-center gap-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <Tick on={asItems.has(name)} />
                  <span className="grid min-w-0"><span className="font-semibold break-words"><bdi>{name}</bdi></span><span className="text-sm text-muted-foreground">{t("Add as an item with no price", "أضفه صنفًا بلا سعر")}</span></span>
                </button>
              ))}
            </div>
          )}
          {list.items.length > 0 && <p role="status" className="text-sm text-muted-foreground">{t(`${items(locale, list.items.length)} in ${enCount(sections, "section")}`, `${items(locale, list.items.length)} في ${arCount(sections, ["قسم واحد", "قسمين", "أقسام", "قسمًا"])}`)}</p>}
          <Button type="button" className={main} disabled={!list.items.length} data-add-list onClick={add}>{t("Add to my menu", "أضفها إلى قائمتي")}</Button>
        </>}>
        <p className="text-sm text-muted-foreground">{t("One item on a line, its price after it. A line without a price is a section's name.", "كل صنف في سطر وبعده سعره. السطر الذي بلا سعر هو اسم قسم.")}</p>
        <Textarea dir="auto" aria-label={t("Your list", "قائمتك")} rows={8} value={text} className="min-h-48 text-base" placeholder={t("Coffee\nLatte 90\nEspresso 45", "قهوة\nلاتيه 90\nإسبريسو 45")}
          onChange={(event) => setText(event.target.value)} />
      </SheetFrame>
    </BottomSheet>
  );
}

/** A ready section's common items, ticked one by one. No prices: they are typed on the prices screen. */
export function ReadySheet({ ctx, ready, chosen, onToggle, onClose }: { ctx: EditorContext; ready: ReadySection; chosen: (title: Localized) => boolean; onToggle: (title: Localized) => void; onClose: () => void }) {
  const { locale } = ctx;
  const t = words(locale);
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={say(ready.title, locale)} onClose={onClose} footer={<Button type="button" className={main} onClick={onClose}>{t("Done", "تم")}</Button>}>
        <ul className="grid">
          {ready.items.map((item) => {
            const on = chosen(item);
            return (
              <li key={item.en}>
                <button type="button" role="checkbox" aria-checked={on} data-common={item.en} onClick={() => onToggle(item)} className="flex min-h-12 w-full items-center gap-3 border-b text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <Tick on={on} /><span className="min-w-0 break-words font-medium">{say(item, locale)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </SheetFrame>
    </BottomSheet>
  );
}

/** "Page 3 is not clear": take it again, type its items, or go on without it. */
export function UnclearSheet({ ctx, pages, total, onRetake, onType, onClose }: { ctx: EditorContext; pages: number[]; total: number; onRetake: (files: File[]) => void; onType: () => void; onClose: () => void }) {
  const { locale } = ctx;
  const t = words(locale);
  const input = useRef<HTMLInputElement>(null);
  const list = (numbers: number[]) => numbers.length < 2 ? numbers.join() : `${numbers.slice(0, -1).join(t(", ", "، "))}${t(" and ", " و")}${numbers.at(-1)}`;
  const read = Array.from({ length: total }, (_, index) => index + 1).filter((page) => !pages.includes(page));
  const which = pages.length === 1 ? t(`Page ${pages[0]} is not clear.`, `الصفحة ${pages[0]} غير واضحة.`) : t(`Pages ${list(pages)} are not clear.`, `الصفحات ${list(pages)} غير واضحة.`);
  const rest = !read.length ? "" : read.length === 1 ? t(` We read page ${read[0]}.`, ` قرأنا الصفحة ${read[0]}.`) : t(` We read pages ${list(read)}.`, ` قرأنا الصفحات ${list(read)}.`);
  const end = <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground rtl:-scale-x-100" />;
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={pages.length === 1 ? t("One page was not clear", "صفحة لم تظهر بوضوح") : t("Some pages were not clear", "صفحات لم تظهر بوضوح")} onClose={onClose}>
        <p role="status" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{which}{rest}</p>
        <div>
          <input ref={input} type="file" accept="image/*,application/pdf" multiple className="hidden" data-retake-input
            onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; if (files.length) { onRetake(files); onClose(); } }} />
          <SetupRow icon={Camera} testId="retake" title={pages.length === 1 ? t(`Take page ${pages[0]} again`, `صوّر الصفحة ${pages[0]} مرة أخرى`) : t("Take those pages again", "صوّر هذه الصفحات مرة أخرى")}
            sub={t("Flat on a table, in daylight", "مستوية على طاولة، في ضوء النهار")} end={end} onPress={() => input.current?.click()} />
          <SetupRow icon={Keyboard} testId="type-page" title={pages.length === 1 ? t("Type its items", "اكتب أصنافها") : t("Type their items", "اكتب أصنافها")} end={end} onPress={() => { onClose(); onType(); }} />
          <SetupRow icon={ChevronsRight} testId="without" title={t("Go on without it", "أكمل بدونها")} end={end} onPress={onClose} />
        </div>
      </SheetFrame>
    </BottomSheet>
  );
}

export function AddButton({ label, onPress, testId, help }: { label: string; onPress: () => void; testId: string; help?: Anchor }) {
  return (
    <Button type="button" variant="secondary" size="touch" data-add={testId} data-help={help} className="h-12 w-full rounded-xl text-base font-semibold" onClick={onPress}>
      <Plus aria-hidden="true" />{label}
    </Button>
  );
}
