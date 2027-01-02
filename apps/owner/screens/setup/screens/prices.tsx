// The "prices" screen of the new setup (piece H of docs/specs/ui-refactor/ONBOARDING.md): "Check names and prices". One tab
// per section, the prices that were hard to read first, each price in a box; a row opens the item; add an item, or choose
// several to move, price, hide or delete. It works on the menu "sections" saved (use-menu.ts). Excludes the rules
// (prices-model.ts), what is typed and not saved (prices-typed.ts), the rows and the windows (prices-*.tsx).
import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, ListChecks, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { arCount, enCount } from "@/apps/shared/plural";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { useUploads } from "../reading";
import { useSetup, useStepFrame } from "../step";
import { say } from "./menu-model";
import { AddSheet, PagesSheet } from "./prices-add";
import { GuestView } from "./prices-guest";
import { ItemView } from "./prices-item";
import { unpricedAsked, unpricedShown } from "./prices-ask";
import { bulk, doubtfulFirst, highestPrice, itemsOf, ownCurrency, tooHigh, unpricedOf, type Bulk } from "./prices-model";
import { needsMainPrice } from "@/apps/owner/screens/catalog/catalog-model";
import { PriceRow, Tabs, type Tab } from "./prices-row";
import { SeveralSheet } from "./prices-several";
import { useTyped, type TypedState } from "./prices-typed";
import { useMenu, type Menu } from "./use-menu";

type View = { kind: "list" } | { kind: "item" | "guest"; id: string };
/** What the list remembers while an item is open. */
type Kept = { tab: string | null; seen: Set<string>; first: Set<string>; /** The items with no price were pointed out. */ told: boolean; scroll: number; undo: { words: string; undo: Parameters<Menu["change"]>[0] } | null; unpriced?: Set<string> };

export default function Screen() {
  const { locale, model } = useSetup();
  const menuState = useMenu();
  const typed = useTyped(menuState);
  const [view, setView] = useState<View>(() => (typed.group && typed.group.at !== "add" ? { kind: "item", id: typed.group.at } : { kind: "list" }));
  const kept = useRef<Kept>({ tab: null, seen: new Set(), first: new Set(), told: false, scroll: 0, undo: null });
  const { menu } = menuState;

  // what was typed before a reload and had not been saved yet
  const recovered = useRef(false);
  useEffect(() => {
    if (!menu || menuState.arriving || recovered.current) return;
    recovered.current = true;
    typed.commitAll();
  });

  function show(next: View) {
    if (view.kind === "list") kept.current.scroll = window.scrollY;
    setView(next);
    window.scrollTo?.(0, next.kind === "list" ? kept.current.scroll : 0);
  }

  const currency = ownCurrency(currencyLabel(pageCurrency(model), locale));
  const product = view.kind !== "list" ? menu?.products.find((each) => each.id === view.id) : undefined;

  if (view.kind === "item" && menu && product) {
    return <ItemView menu={menu} product={product} language={menuState.language} currency={currency} typed={typed} problem={menuState.problem}
      onChange={(change) => void menuState.change(change)} onBack={() => show({ kind: "list" })}
      // saved first, so the page drawn is the one with what was just typed
      onGuest={() => { typed.commit(product.id); void menuState.flush().then((saved) => { if (saved) show({ kind: "guest", id: product.id }); }); }} />;
  }
  if (view.kind === "guest" && product) return <GuestView itemId={product.id} onBack={() => show({ kind: "item", id: product.id })} onDone={() => show({ kind: "list" })} />;
  return <ListView menuState={menuState} typed={typed} currency={currency} kept={kept.current} onOpen={(id) => show({ kind: "item", id })} />;
}

function ListView({ menuState, typed, currency, kept, onOpen }: { menuState: Menu; typed: TypedState; currency: string; kept: Kept; onOpen: (id: string) => void }) {
  const { locale, go } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const uploads = useUploads();
  const { menu, marks } = menuState;
  const [chosen, setChosen] = useState(kept.tab);
  const [open, setOpen] = useState<"add" | "several" | "pages" | null>(() => (typed.group?.at === "add" ? "add" : null));
  const [hint, setHint] = useState("");
  const [undo, setUndo] = useState(kept.undo);
  const ready = Boolean(menu) && !menuState.arriving;
  // asked by the "menu-ready" checkpoint: the items with no price, from every section, until a section is picked
  const [asked] = useState(unpricedAsked);
  useEffect(unpricedShown, []);
  if (asked && ready && !kept.unpriced) {
    kept.unpriced = new Set(unpricedOf(menu!).map((product) => product.id));
    kept.told = true; // that list points them out, so the main button does not again
  }
  const missing = chosen === null ? (menu?.products.filter((product) => kept.unpriced?.has(product.id)) ?? []) : [];

  const doubts = marks.unsure;
  const tabs: Tab[] = menu ? [...menu.categories.map((each) => ({ id: each.id, name: say(each.title, locale) })), { id: "", name: t("No section", "بلا قسم") }]
    .map((entry) => { const items = itemsOf(menu, entry.id); return { ...entry, count: items.length, doubted: items.some((item) => doubts[item.id]) }; })
    .filter((entry) => entry.id !== "" || entry.count > 0) : [];
  // the section with something to check, until the owner picks one
  // "*" is the list of items with no price: no section's tab is pressed
  const section = missing.length ? "*" : tabs.find((tab) => tab.id === chosen)?.id ?? tabs.find((tab) => tab.doubted)?.id ?? tabs[0]?.id ?? "";
  const pick = (id: string) => { setHint(""); setChosen(id); kept.tab = id; };
  if (ready) kept.seen.add(section);
  // what was hard to read stays at the top while it is fixed
  for (const id of Object.keys(doubts)) kept.first.add(id);

  const items = missing.length ? missing : menu ? doubtfulFirst(itemsOf(menu, section), kept.first) : [];
  const priceDoubts = items.filter((item) => doubts[item.id]?.includes("price")).length;
  const nameDoubts = items.filter((item) => doubts[item.id]?.includes("name")).length;
  // only what a guest can meet: shown, and in a section
  const unpriced = menu ? unpricedOf(menu).map((product) => ({ tab: tabs.find((tab) => tab.id && itemsOf(menu, tab.id).some((item) => item.id === product.id))?.id ?? section, id: product.id })) : [];
  // sized items: what they lack is the price the sizes add to
  const main = menu ? unpricedOf(menu).some(needsMainPrice) : false;
  const noPrice = unpriced.length === 1
    ? t(`1 item has no ${main ? "main " : ""}price. Guests don’t see it until it has one.`, `صنف واحد بلا سعر${main ? " أساسي" : ""}. لا يراه العملاء قبل كتابة سعره${main ? " الأساسي" : ""}.`)
    : t(`${unpriced.length} items have no ${main ? "main " : ""}price. Guests don’t see them until they have one.`, `${arCount(unpriced.length, ["صنف واحد", "صنفان", "أصناف", "صنفًا"])} بلا سعر${main ? " أساسي" : ""}. لا يظهر للعملاء صنف قبل كتابة سعره${main ? " الأساسي" : ""}.`);
  const pages = uploads.menu.flatMap((photo) => (photo.file && photo.url ? [photo.url] : []));
  const empty = ready && !menu!.products.length;

  useStepFrame({
    ...(empty ? {} : { primary: t("Prices are right", "الأسعار صحيحة") }),
    disabled: !ready,
    hint: hint || menuState.problem,
    keep: typed.commitAll,
    onPrimary: async () => {
      typed.commitAll();
      const wrong = menu!.products.find((product) => typed.items[product.id]?.price !== undefined && typed.bad(product.id).includes("price"));
      if (wrong) {
        pick(tabs.find((tab) => itemsOf(menu!, tab.id).some((item) => item.id === wrong.id))?.id ?? section);
        setHint(tooHigh(typed.items[wrong.id]!.price!) ? highestPrice(locale) : t("Fix the price marked in red first.", "صحّح السعر المحدد بالأحمر أولًا."));
        return false;
      }
      if (!(await menuState.flush())) { setHint(t("Your menu is not saved yet. Press again.", "لم تُحفظ قائمتك بعد. اضغط مرة أخرى.")); return false; }
      // a section with something hard to read is shown before the owner says the prices are right
      const unseen = tabs.find((tab) => tab.doubted && !kept.seen.has(tab.id));
      if (unseen) {
        pick(unseen.id);
        setHint(t("Check these too, then press again.", "راجع هذه أيضًا، ثم اضغط مرة أخرى."));
        window.scrollTo?.(0, 0);
        return false;
      }
      // items with no price are pointed out once, then the owner may go on without them
      if (unpriced.length && !kept.told) {
        kept.told = true;
        const first = unpriced.find((each) => each.tab === section) ?? unpriced[0]!;
        pick(first.tab);
        setHint(`${noPrice} ${t("Press again to go on.", "اضغط مرة أخرى للمتابعة.")}`);
        requestAnimationFrame(() => document.querySelector(`[data-item="${CSS.escape(first.id)}"]`)?.scrollIntoView?.({ block: "center" }));
        return false;
      }
      menuState.mark((now) => ({ ...now, unsure: {} }));
      return true;
    },
  });

  const heading = <h1 className="text-2xl font-semibold">{t("Check names and prices", "راجع الأسماء والأسعار")}</h1>;

  if (!menu || !ready) {
    return (
      <div className="grid gap-3">
        {heading}
        {menuState.problem ? <Button type="button" variant="secondary" size="touch" onClick={menuState.retry}>{t("Try again", "حاول مرة أخرى")}</Button> : <LoadingState />}
      </div>
    );
  }

  const change = (next: Parameters<Menu["change"]>[0]) => { setHint(""); void menuState.change(next); };
  const keepUndo = (next: Kept["undo"]) => { kept.undo = next; setUndo(next); };
  function doToAll(ids: Set<string>, action: Bulk) {
    const made = bulk(menu!, ids, action);
    // what was typed for these is replaced by what is done to them
    for (const id of ids) {
      const value = typed.items[id];
      if (value && action.kind === "delete") typed.forget(id, value);
      else if (value?.price !== undefined && action.kind === "price") typed.forget(id, { price: value.price });
    }
    if (action.kind === "price") {
      menuState.mark((now) => {
        const unsure = { ...now.unsure };
        for (const id of ids) { const left = unsure[id]?.filter((doubt) => doubt !== "price"); if (left?.length) unsure[id] = left; else delete unsure[id]; }
        return { ...now, unsure };
      });
    }
    change(made.change);
    const n = locale === "en" ? enCount(ids.size, "item") : arCount(ids.size, ["صنف واحد", "صنفين", "أصناف", "صنفًا"]);
    const words = action.kind === "move" ? t(`Moved ${n} to ${say(menu!.categories.find((each) => each.id === action.to)?.title, locale)}.`, `نقلنا ${n} إلى «${say(menu!.categories.find((each) => each.id === action.to)?.title, locale)}».`)
      : action.kind === "price" ? t(`New price for ${n}.`, `سعر جديد لـ${n}.`)
      : action.kind === "delete" ? t(`Deleted ${n}.`, `حذفنا ${n}.`)
      : action.on ? t(`${n} shown again.`, `أظهرنا ${n}.`) : t(`Hid ${n} from guests.`, `أخفينا ${n} عن العملاء.`);
    keepUndo({ words, undo: made.undo });
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5" data-section={section}>
      {heading}
      {empty ? (
        <>
          <p className="text-sm text-muted-foreground">{t("Your menu has no items yet.", "لا توجد أصناف في قائمتك بعد.")}</p>
          <Button type="button" variant="secondary" size="touch" data-add-menu onClick={() => go("sections")}>{t("Add your menu first", "أضف قائمتك أولًا")}</Button>
          <Button type="button" variant="secondary" size="touch" data-add="item" data-help="tour.setup.prices.add" onClick={() => setOpen("add")}><Plus aria-hidden="true" />{t("Add an item", "أضف صنفًا")}</Button>
        </>
      ) : (
        <>
          <div data-help="tour.setup.prices.tabs" className="min-w-0"><Tabs label={t("Sections", "الأقسام")} tabs={tabs} chosen={section} onChoose={pick} /></div>
          {priceDoubts + nameDoubts > 0 && (
            <div role="status" data-help="tour.setup.prices.doubts" data-doubts={priceDoubts || nameDoubts} className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl bg-orange-50 px-3 py-1 text-sm text-orange-900">
              <b className="flex min-h-9 items-center">{priceDoubts
                ? locale === "en" ? (priceDoubts === 1 ? "1 price was hard to read" : `${priceDoubts} prices were hard to read`)
                  : arCount(priceDoubts, ["سعر واحد لم يظهر بوضوح", "سعران لم يظهرا بوضوح", "أسعار لم تظهر بوضوح", "سعرًا لم يظهر بوضوح"])
                : locale === "en" ? (nameDoubts === 1 ? "1 name was hard to read" : `${nameDoubts} names were hard to read`)
                  : arCount(nameDoubts, ["اسم واحد لم يظهر بوضوح", "اسمان لم يظهرا بوضوح", "أسماء لم تظهر بوضوح", "اسمًا لم يظهر بوضوح"])}</b>
              {pages.length > 0 && <button type="button" data-see-pages onClick={() => setOpen("pages")} className="flex min-h-11 items-center gap-1 underline-offset-4 hover:underline"><ImageIcon aria-hidden="true" className="size-4" />{t("See the page", "شاهد الصفحة")}</button>}
            </div>
          )}
          {undo && (
            <div role="status" data-undo className="flex items-center justify-between gap-3 rounded-xl bg-muted py-1 ps-3 pe-1 text-sm">
              <span className="min-w-0">{undo.words}</span>
              <Button type="button" variant="ghost" size="touch" className="shrink-0 font-semibold" onClick={() => { change(undo.undo); keepUndo(null); }}>{t("Undo", "تراجع")}</Button>
            </div>
          )}
          {missing.length > 0 && <h2 className="text-sm font-semibold" data-no-price-list>{missing.some(needsMainPrice) ? t("Items with no main price", "أصناف بلا سعر أساسي") : t("Items with no price", "أصناف بلا سعر")}</h2>}
          {items.length ? (
            <ul className="-mt-1 grid">
              {items.map((product) => (
                <PriceRow key={product.id} product={product} currency={currency} typed={typed.items[product.id]?.price} bad={typed.items[product.id]?.price !== undefined && typed.bad(product.id).includes("price")}
                  priceDoubt={Boolean(doubts[product.id]?.includes("price"))} nameDoubt={Boolean(doubts[product.id]?.includes("name"))} missing={kept.told && product.priceMinor === null}
                  onPrice={(price) => { setHint(""); typed.type(product.id, { price }); }} onLeave={() => typed.commit(product.id)} onOpen={() => { typed.commit(product.id); onOpen(product.id); }} />
              ))}
            </ul>
          ) : <p className="py-4 text-center text-sm text-muted-foreground">{t("No items in this section.", "لا توجد أصناف في هذا القسم.")}</p>}
          {unpriced.length > 0 && <p className="text-xs text-muted-foreground" data-unpriced>{noPrice}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" size="touch" data-add="item" data-help="tour.setup.prices.add" className="h-auto min-h-12 rounded-xl px-2 text-[15px] font-semibold whitespace-normal" onClick={() => setOpen("add")}><Plus aria-hidden="true" />{t("Add an item", "أضف صنفًا")}</Button>
            <Button type="button" variant="secondary" size="touch" data-add="several" data-help="tour.setup.prices.several" className="h-auto min-h-12 rounded-xl px-2 text-[15px] font-semibold whitespace-normal" onClick={() => { typed.commitAll(); setOpen("several"); }}><ListChecks aria-hidden="true" />{t("Choose several", "اختر عدة")}</Button>
          </div>
        </>
      )}

      {open === "add" && <AddSheet menu={menu} language={menuState.language} currency={currency} typed={typed} sectionId={section} onChange={change} onClose={() => setOpen(null)} />}
      {open === "several" && <SeveralSheet menu={menu} currency={currency} tabs={tabs} section={missing.length ? tabs[0]?.id ?? "" : section} onSection={pick} onDo={doToAll} onClose={() => setOpen(null)} />}
      {open === "pages" && <PagesSheet pages={pages} onClose={() => setOpen(null)} />}
    </div>
  );
}
