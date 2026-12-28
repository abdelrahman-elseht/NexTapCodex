// Owns "What is free?" (the card as customers see it, stamps needed, the free item as one line, the words under the phone
// box) and "Pick the free item" (from the menu, with its categories in the Products order, or words written only for
// stamps). A pick saves at once (use-program-save.ts). Spec: docs/specs/ui-refactor/LOYALTY_SCREEN.md.
import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Coffee, Minus, Pencil, Plus, Search } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { arCount } from "@/apps/shared/plural";
import { cn } from "@/apps/shared/utils";
import type { CatalogCategory, CatalogProduct } from "../catalog/catalog-model";
import { headingOf, matches, plainWords } from "../catalog/product-list";
import { nameOf, ProductThumb } from "../catalog/product-row";
import { SwitchRow } from "../live-editor/editors/controls";
import type { Program } from "../counter/counter-api";
import { StampRow, type LoyaltyView } from "./bits";
import { categoryWords, itemWords, picked, priceWords, UNPICKED, type FreeWords, type Menu } from "./free-item";
import { GiftDiscount } from "./gift-discount";
import { categoryGift, giftOfPicked, isPlain, itemGift, onOrders, WORDS_ONLY, type Gift, type GiftPick } from "./gift-model";
import { inSentence, limits, lineWords, programLine, stampsWords } from "./rules";
import type { SaveState } from "./use-program-save";

type Shared = { businessId: string; pageId: string; locale: "en" | "ar"; program: Program; state: SaveState; menu: Menu | null | undefined; retry: () => void };

const note = "rounded-2xl bg-muted p-4 text-sm";

const categoryName = (category: CatalogCategory, locale: "en" | "ar") => category.title[locale] || category.title.en || category.title.ar || category.id;

/** `blank`: what stands where a row has no picture: the cup unless said otherwise. */
function Thumb({ businessId, pageId, locale, product, on, blank }: { businessId: string; pageId: string; locale: "en" | "ar"; product?: CatalogProduct | undefined; on?: boolean; blank?: "space" | "none" | undefined }) {
  if (!product?.imageAssetId && blank) return blank === "space" ? <span aria-hidden="true" className="size-11 shrink-0" /> : null;
  return product?.imageAssetId
    ? <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-11" />
    : <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-lg", on ? "bg-background text-foreground" : "bg-muted")}><Coffee aria-hidden="true" className="size-5" /></span>;
}

export function FreeItem({ businessId, pageId, locale, program, state, menu, save, openView }: Shared & {
  save: (patch: Partial<Program>) => void; openView: (view: LoyaltyView) => void;
}) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [low, high] = limits.stampsNeeded;
  const [opened] = useState(program.stampsNeeded);
  // Presses in a row are one save.
  const [count, setCount] = useState(program.stampsNeeded);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout> | null; value: number }>({ timer: null, value: program.stampsNeeded });
  const flush = () => {
    if (!pending.current.timer) return;
    clearTimeout(pending.current.timer); pending.current.timer = null;
    save({ stampsNeeded: pending.current.value });
  };
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => () => latest.current(), []);
  useEffect(() => { if (!pending.current.timer) setCount(program.stampsNeeded); }, [program.stampsNeeded]);
  const step = (by: number) => {
    const next = Math.min(high, Math.max(low, count + by));
    if (next === count) return;
    setCount(next);
    if (pending.current.timer) clearTimeout(pending.current.timer);
    pending.current = { value: next, timer: setTimeout(() => latest.current(), 700) };
  };

  const reward = ar ? program.rewardAr : program.rewardEn;
  const on = menu ? picked(program.rewardEn, menu) : null;
  const product = on && "product" in on ? on.product : undefined;
  const name = product ? nameOf(product, locale) : on && "category" in on ? tr(`Any from ${categoryName(on.category, locale)}`, `أي صنف من ${categoryName(on.category, locale)}`) : reward;
  const price = product && menu ? priceWords(product, menu.currency) : "";
  const from = !menu ? "" : on ? `${tr("On your menu", "من قائمتك")}${price ? ` · ${price}` : ""}`
    : program.rewardEn === UNPICKED ? tr("Press to pick from your menu", "اضغط لتختار من قائمتك") : onOrders(program.gift) ? "" : tr("Only for stamps", "للأختام فقط");
  const works = onOrders(program.gift) ? program.gift : null;
  // a free item picked before gifts worked on orders: the menu still names it, so one press is enough
  const couldWork = !works && on ? giftOfPicked(on) : null;
  return (
    <>
      <div className="grid justify-items-center gap-3 rounded-2xl bg-muted p-4">
        <StampRow filled={Math.min(5, count - 1)} needed={count} center />
        <p className="text-center text-sm font-semibold">{stampsWords(count, ar)} = {ar ? reward : inSentence(reward)}</p>
      </div>
      <div className="grid gap-1">
        <p className="text-sm font-semibold">{tr("Stamps needed", "عدد الأختام المطلوبة")}</p>
        <div className="flex items-center justify-between rounded-xl border p-1" data-help="loyalty.stamps" data-help-state={state}>
          <Button type="button" variant="secondary" size="touch-icon" aria-label={tr("One stamp fewer", "ختم أقل")} disabled={count <= low} onClick={() => step(-1)}><Minus aria-hidden="true" /></Button>
          <span aria-live="polite" className="text-xl font-semibold">{count}</span>
          <Button type="button" variant="secondary" size="touch-icon" aria-label={tr("One stamp more", "ختم أكثر")} disabled={count >= high} onClick={() => step(1)}><Plus aria-hidden="true" /></Button>
        </div>
      </div>
      <div className="grid gap-1">
        <p className="text-sm font-semibold">{tr("The gift", "الهدية")}</p>
        <button type="button" data-help="loyalty.reward" onClick={() => openView("pick")}
          className="flex min-h-16 w-full items-center gap-3 rounded-xl border px-3 text-start transition-transform active:scale-[0.99]">
          <Thumb businessId={businessId} pageId={pageId} locale={locale} product={product} />
          <span className="min-w-0 flex-1"><span className="block break-words font-semibold">{name}</span>
            {from && <span className="block text-sm text-muted-foreground">{from}</span>}</span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 rtl:rotate-180" />
        </button>
        {menu && program.rewardEn !== UNPICKED && <div className="grid gap-2 px-1 pt-1" data-testid="gift-use">
          <p className="text-sm">{works ? tr("Customers use it in their order by themselves, or show its code to the cashier.", "يستخدمها العميل في طلبه بنفسه، أو يعرض كودها على الكاشير.")
            : tr("Customers show its code to the cashier.", "يعرض العميل كودها على الكاشير.")}</p>
          {couldWork && <Button type="button" variant="outline" size="touch" className="justify-self-start" disabled={state === "saving"} onClick={() => save({ gift: couldWork })}>{tr("Let customers use it in their order", "اسمح للعميل باستخدامها في طلبه")}</Button>}
          {works && <SwitchRow checked={works.alone !== true} label={tr("Works together with your offers", "تعمل مع عروضك")} onCheckedChange={(both) => {
            const { alone: _alone, ...gift } = works;
            save({ gift: both ? gift as Gift : { ...works, alone: true } });
          }} />}
        </div>}
      </div>
      <div className="grid gap-1">
        <p className="text-sm font-semibold">{tr("Words under the phone box", "الكلام تحت خانة الرقم")}</p>
        <button type="button" onClick={() => openView("words")} aria-label={tr("Change the words under the phone box", "غيّر الكلام تحت خانة الرقم")}
          className="flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-start text-sm transition-transform active:scale-[0.99]">
          <span className="min-w-0 flex-1 break-words">{lineWords(program, ar)}</span><Pencil aria-hidden="true" className="size-4 shrink-0" />
        </button>
      </div>
      {count < opened && <p className={note}>{tr(`Customers keep their stamps. Anyone who already has ${count} or more gets the free item on their next stamp.`,
        `يحتفظ العملاء بأختامهم. من لديه ${arCount(count, ["ختم واحد", "ختمان", "أختام", "ختمًا"])} أو أكثر يحصل على الهدية مع ختمه التالي.`)}</p>}
      {count > opened && <p className={note}>{tr("Customers keep the free items they already earned. Only new stamps count toward the new number.",
        "يحتفظ العملاء بالهدايا التي كسبوها بالفعل. الأختام الجديدة فقط تُحسب للعدد الجديد.")}</p>}
    </>
  );
}

/** onPick: the chosen words; the screen saves them and goes back. */
export function PickItem({ businessId, pageId, locale, program, menu, retry, onPick, bare }: Shared & { onPick: (words: GiftPick) => void;
  /** Rows show only the items' own pictures, no cup (the new setup). */
  bare?: boolean;
}) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const on = menu ? picked(program.rewardEn, menu) : null;
  const discount = onOrders(program.gift) && !isPlain(program.gift);
  const custom = !!menu && !on && !discount && program.rewardEn !== UNPICKED;
  const [chosen, setChosen] = useState<"menu" | "discount" | "own" | null>(null);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("all");
  const [own, setOwn] = useState<FreeWords | null>(null);
  const kind = chosen ?? (discount && !bare ? "discount" : custom || (menu && !menu.products.length) ? "own" : "menu");
  const blank = !bare ? undefined : menu?.products.some((one) => one.imageAssetId) ? "space" : "none";
  const words = own ?? (custom ? { rewardEn: program.rewardEn, rewardAr: program.rewardAr } : { rewardEn: "", rewardAr: "" });
  const ready = !!words.rewardEn.trim() && !!words.rewardAr.trim();

  const row = (key: string, title: string, detail: string, selected: boolean, product: CatalogProduct | undefined, choose: () => void) => (
    <button key={key} type="button" aria-pressed={selected} onClick={choose}
      className={cn("flex min-h-14 w-full items-center gap-3 py-2 text-start transition-transform active:scale-[0.99]", selected ? "rounded-xl bg-primary px-2 text-primary-foreground" : "border-b")}>
      <Thumb businessId={businessId} pageId={pageId} locale={locale} product={product} on={selected} blank={blank} />
      <span className="min-w-0 flex-1"><span className="block break-words font-semibold">{title}</span>
        {detail && <span className={cn("block text-sm", !selected && "text-muted-foreground")}>{detail}</span>}</span>
      {selected && <Check aria-hidden="true" className="size-5 shrink-0" />}
    </button>
  );

  const list = () => {
    if (menu === undefined) return <p className="text-sm text-muted-foreground">{tr("Loading…", "جارٍ التحميل…")}</p>;
    if (menu === null) return <div className="grid justify-items-start gap-2"><p role="alert" className="text-sm">{tr("Couldn't load your menu.", "تعذر تحميل قائمتك.")}</p>
      <Button type="button" variant="outline" size="touch" onClick={retry}>{tr("Try again", "حاول مرة أخرى")}</Button></div>;
    if (!menu.products.length) return <p className="text-sm text-muted-foreground">{tr("Your menu is empty. Add items on Products, or write one only for stamps.", "قائمتك فارغة. أضف أصنافًا من «المنتجات»، أو اكتب هدية للأختام فقط.")}</p>;
    const shown = menu.categories.filter((category) => menu.products.some((one) => headingOf(one, menu.categories) === category.id));
    const only = shown.some((category) => category.id === tab) ? tab : "all";
    const wanted = plainWords(query);
    const groups = shown.filter((category) => only === "all" || category.id === only).map((category) => ({
      category,
      rows: menu.products.filter((one) => headingOf(one, menu.categories) === category.id && matches(one, query)),
      any: !wanted || plainWords(`${category.title.en ?? ""} ${category.title.ar ?? ""}`).includes(wanted),
    })).filter((group) => group.rows.length || group.any);
    return (
      <>
        <label className="relative block">
          <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={tr("Search your menu", "ابحث في قائمتك")}
            placeholder={tr("Search your menu", "ابحث في قائمتك")} className="h-12 border-0 bg-muted ps-10 text-base" />
        </label>
        {shown.length > 1 && <div role="group" aria-label={tr("Categories", "الفئات")} className="-mx-1 flex gap-1 overflow-x-auto px-1 py-1">
          {[{ id: "all", name: tr("All", "الكل") }, ...shown.map((category) => ({ id: category.id, name: categoryName(category, locale) }))].map((entry) => (
            <button key={entry.id} type="button" aria-pressed={only === entry.id} onClick={() => setTab(entry.id)}
              className={cn("min-h-11 shrink-0 rounded-lg px-4 text-sm font-medium transition-transform active:scale-[0.97]", only === entry.id ? "bg-foreground text-background" : "hover:bg-muted")}>{entry.name}</button>
          ))}
        </div>}
        {groups.map(({ category, rows, any }) => {
          const title = categoryName(category, locale);
          return (
            <section key={category.id} aria-label={title} className="grid gap-1">
              <h2 className="pt-2 text-sm text-muted-foreground">{title}</h2>
              {any && row(`any-${category.id}`, tr(`Any from ${title}`, `أي صنف من ${title}`), "", !!on && "category" in on && on.category.id === category.id, undefined, () => onPick({ ...categoryWords(category.title), gift: categoryGift(category.id) }))}
              {rows.map((product) => row(product.id, nameOf(product, locale), priceWords(product, menu.currency), !!on && "product" in on && on.product.id === product.id, product, () => onPick({ ...itemWords(product.title), gift: itemGift(product.id) })))}
            </section>
          );
        })}
        {!groups.length && <p className="py-6 text-center text-sm text-muted-foreground">{tr("No item matches this search.", "لا يوجد صنف يطابق البحث.")}</p>}
      </>
    );
  };

  return (
    <div className="grid gap-3" data-help="loyalty.pick">
      <div role="radiogroup" aria-label={tr("Where the free item comes from", "مصدر الهدية")} className={cn("grid gap-2", bare ? "grid-cols-2" : "grid-cols-3")}>
        {(bare ? ["menu", "own"] as const : ["menu", "discount", "own"] as const).map((one) => (
          <button key={one} type="button" role="radio" aria-checked={kind === one} onClick={() => setChosen(one)}
            className={cn("min-h-12 rounded-lg px-2 text-sm font-medium transition-transform active:scale-[0.98]", kind === one ? "bg-primary text-primary-foreground" : "bg-muted")}>
            {one === "menu" ? tr("Free item", "صنف مجاني") : one === "discount" ? tr("A discount", "خصم") : tr("Only for stamps", "للأختام فقط")}
          </button>
        ))}
      </div>
      {kind === "menu" || (kind === "discount" && !menu) ? list() : kind === "discount" ? <GiftDiscount locale={locale} gift={program.gift} menu={menu!} onPick={onPick} /> : (
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); if (ready) onPick({ rewardEn: words.rewardEn.trim(), rewardAr: words.rewardAr.trim(), gift: WORDS_ONLY }); }}>
          <p className="text-sm text-muted-foreground">{tr("Something that is not on your menu, made just for this card. Your staff give it: customers can't use it in their order.", "شيء ليس في قائمتك، مخصص لهذه البطاقة فقط. يعطيها موظفوك، ولا يستخدمها العميل في طلبه.")}</p>
          <label className="grid gap-1 text-sm font-semibold">{tr("Name in English", "الاسم بالإنجليزية")}
            <Input dir="ltr" className="h-12 rtl:text-right" value={words.rewardEn} maxLength={60} onChange={(event) => setOwn({ ...words, rewardEn: event.target.value })} /></label>
          <label className="grid gap-1 text-sm font-semibold">{tr("Name in Arabic", "الاسم بالعربية")}
            <Input dir="rtl" className="h-12" value={words.rewardAr} maxLength={60} onChange={(event) => setOwn({ ...words, rewardAr: event.target.value })} /></label>
          {ready && program.lineMode === "default" && <div className="grid gap-1">
            <p className="text-sm font-semibold">{tr("Customers read", "يقرأ العملاء")}</p>
            <p className={note}>{programLine({ ...program, rewardEn: words.rewardEn.trim(), rewardAr: words.rewardAr.trim() })[locale]}</p>
          </div>}
          <Button type="submit" size="touch-lg" className="w-full text-base" disabled={!ready}>{tr("Use this", "استخدم هذا")}</Button>
        </form>
      )}
    </div>
  );
}
