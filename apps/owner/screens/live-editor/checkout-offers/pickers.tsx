// Owns the screens an offer's closed lines and item boxes open: "When is it on?", "Order types", "Name guests see" and
// "On which items?" (whole menu, categories, or items one by one). Each keeps its own choice until Done.
// Excludes the offer card itself (offer-card.tsx) and saving.
import { useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { MAX_DEAL_NAME, MAX_DEAL_PRODUCTS, type OrderDealMode } from "@/workers/phase1-foundation/src/domain/order-deals";
import { wallTime } from "@/apps/shared/clock";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { sideChosen, sideMembers, type DealDraft, type ItemScope, type ItemSide } from "../editors/order-deal-builder";
import { categoryName, dateWords, modeName, money, nameOf, WEEK, whenSentence, type Menu, type MenuItem } from "./offer-model";
import { ChoiceCard, MainButton, Mark, Screen } from "./parts";

type When = Pick<DealDraft, "days" | "hourFrom" | "hourTo" | "from" | "to">;
const ALL_DAYS = WEEK.map((entry) => entry.day);

/** A time or date shown in words, with the phone's own picker behind it. */
function PickBox({ label, type, value, shown, onChange, clearWords, help }: {
  label: string; type: "time" | "date"; value: string; shown: string; onChange: (next: string) => void; clearWords: string; help?: string;
}) {
  return (
    <div data-help={help} className="grid content-start gap-1">
      <span aria-hidden="true" className="text-sm font-semibold">{label}</span>
      <label className="relative flex min-h-13 items-center justify-between gap-2 rounded-xl border-2 px-3 font-bold focus-within:border-foreground">
        <bdi dir="auto" className="min-w-0 truncate">{shown}</bdi>
        <input type={type} {...(type === "time" ? { step: 900 } : {})} aria-label={label} value={value}
          onChange={(event) => onChange(event.target.value)}
          onClick={(event) => { try { event.currentTarget.showPicker(); } catch { /* the box itself takes the typing */ } }}
          className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </label>
      {value && <button type="button" className="min-h-9 justify-self-start text-sm font-semibold underline underline-offset-4" onClick={() => onChange("")}>{clearWords}</button>}
    </div>
  );
}

export function WhenScreen({ locale, timeZone, draft, onDone, onBack }: { locale: Locale; timeZone: string; draft: DealDraft; onDone: (when: When) => void; onBack: () => void }) {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const [when, setWhen] = useState<When>({ days: draft.days, hourFrom: draft.hourFrom, hourTo: draft.hourTo, from: draft.from, to: draft.to });
  const [some, setSome] = useState(Boolean(draft.days.length || draft.hourFrom || draft.hourTo || draft.from || draft.to));
  const [days, setDays] = useState<string[]>(draft.days.length ? draft.days : ALL_DAYS);
  const set = (change: Partial<When>) => setWhen((current) => ({ ...current, ...change }));
  const problem = !some ? "" : !days.length ? say("Pick at least one day.", "اختر يومًا واحدًا على الأقل.")
    : Boolean(when.hourFrom) !== Boolean(when.hourTo) || (when.hourFrom && when.hourFrom === when.hourTo) ? say("Enter both times, and make them different, or leave both empty.", "أدخل الوقتين مختلفين، أو اتركهما فارغين.")
      : when.from && when.to && when.from > when.to ? say("The last day must come after the first day.", "يجب أن يأتي آخر يوم بعد أول يوم.") : "";
  const result: When = some ? { ...when, days: days.length === 7 ? [] : days } : { days: [], hourFrom: "", hourTo: "", from: "", to: "" };
  return (
    <Screen testId="when" tour={<TourButton sub="page-offer-when" />} locale={locale} title={say("When is it on?", "متى يعمل العرض؟")} onBack={onBack}
      footer={<MainButton help="tour.when.done" disabled={Boolean(problem)} onClick={() => onDone(result)}>{say("Done", "تم")}</MainButton>}>
      <div role="radiogroup" aria-label={say("When is it on?", "متى يعمل العرض؟")} className="grid gap-2">
        <ChoiceCard help="tour.when.always" on={!some} title={say("All the time", "طوال الوقت")} line={say("Every day, day and night", "كل يوم، ليلًا ونهارًا")} onPress={() => setSome(false)} />
        <ChoiceCard help="tour.when.some" on={some} title={say("Only some days or hours", "في أيام أو ساعات معينة فقط")} line={say("For example Friday, 3 to 5 PM", "مثلًا الجمعة من 3 إلى 5 مساءً")} onPress={() => setSome(true)} />
      </div>
      {some && (
        <>
          <div data-help="tour.when.days" className="grid gap-1">
            <span className="text-sm font-semibold">{say("Days", "الأيام")}</span>
            <div role="group" aria-label={say("Days", "الأيام")} className="grid grid-cols-4 gap-1 min-[380px]:grid-cols-7">
              {WEEK.map(({ day, short }) => (
                <button key={day} type="button" aria-pressed={days.includes(day)}
                  onClick={() => setDays((current) => current.includes(day) ? current.filter((one) => one !== day) : ALL_DAYS.filter((one) => one === day || current.includes(one)))}
                  className={cn("min-h-11 min-w-0 rounded-lg text-xs font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", days.includes(day) ? "bg-primary text-primary-foreground" : "bg-muted")}>
                  {say(...short)}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <PickBox help="tour.when.hours" type="time" label={say("From", "من")} value={when.hourFrom} shown={when.hourFrom ? wallTime(when.hourFrom, locale) : say("Any time", "أي وقت")} onChange={(hourFrom) => set({ hourFrom })} clearWords={say("Clear", "مسح")} />
            <PickBox type="time" label={say("To", "إلى")} value={when.hourTo} shown={when.hourTo ? wallTime(when.hourTo, locale) : say("Any time", "أي وقت")} onChange={(hourTo) => set({ hourTo })} clearWords={say("Clear", "مسح")} />
            <PickBox help="tour.when.dates" type="date" label={say("First day", "أول يوم")} value={when.from} shown={when.from ? dateWords(when.from, locale) : say("Right away", "فورًا")} onChange={(from) => set({ from })} clearWords={say("Clear", "مسح")} />
            <PickBox type="date" label={say("Last day", "آخر يوم")} value={when.to} shown={when.to ? dateWords(when.to, locale) : say("No end", "بلا نهاية")} onChange={(to) => set({ to })} clearWords={say("Clear", "مسح")} />
          </div>
          {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p>
            : <p className="rounded-xl bg-muted px-3 py-2 text-sm">{whenSentence({ ...draft, ...result }, locale, timeZone)}</p>}
        </>
      )}
    </Screen>
  );
}

const MODES: OrderDealMode[] = ["dine_in", "delivery", "pickup"];

export function TypesScreen({ locale, draft, onDone, onBack }: { locale: Locale; draft: DealDraft; onDone: (modes: OrderDealMode[]) => void; onBack: () => void }) {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const [modes, setModes] = useState<OrderDealMode[]>(draft.modes.length ? draft.modes : MODES);
  return (
    <Screen testId="types" locale={locale} title={say("For which orders?", "على أي طلبات؟")} onBack={onBack}
      footer={<MainButton disabled={!modes.length} onClick={() => onDone(modes.length === 3 ? [] : modes)}>{say("Done", "تم")}</MainButton>}>
      <ul className="grid divide-y border-y">
        {MODES.map((mode) => (
          <li key={mode}>
            <button type="button" role="checkbox" aria-checked={modes.includes(mode)} className="flex min-h-13 w-full items-center justify-between gap-3 text-start font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={() => setModes((current) => current.includes(mode) ? current.filter((one) => one !== mode) : MODES.filter((one) => one === mode || current.includes(one)))}>
              {modeName(mode, locale)}<Mark on={modes.includes(mode)} />
            </button>
          </li>
        ))}
      </ul>
      {!modes.length && <p role="alert" className="text-sm text-destructive">{say("Pick at least one.", "اختر نوعًا واحدًا على الأقل.")}</p>}
    </Screen>
  );
}

export function NameScreen({ locale, language, name, auto, onDone, onBack }: { locale: Locale; language: Locale; name: string; auto: string; onDone: (name: string) => void; onBack: () => void }) {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const [value, setValue] = useState(name || auto);
  return (
    <Screen testId="name" locale={locale} title={say("Name guests see", "الاسم الذي يراه العميل")} onBack={onBack}
      footer={<MainButton onClick={() => onDone(value.trim() === auto ? "" : value.trim())}>{say("Done", "تم")}</MainButton>}>
      <label htmlFor="offer-name" className="sr-only">{say("Name guests see", "الاسم الذي يراه العميل")}</label>
      <Input id="offer-name" dir={language === "ar" ? "rtl" : "ltr"} value={value} maxLength={MAX_DEAL_NAME} onChange={(event) => setValue(event.target.value)} className="h-13 rounded-xl border-2 text-base font-bold md:text-base" />
      <p className="text-xs text-muted-foreground">{say(`Guests read this in their cart. Leave it empty to use “${auto}”.`, `يقرأ العميل هذا الاسم في سلته. اتركه فارغًا لاستخدام «${auto}».`)}</p>
    </Screen>
  );
}

const TABS: Array<[ItemScope, string, string]> = [["all", "Whole menu", "القائمة كلها"], ["categories", "Categories", "الفئات"], ["items", "Items", "المنتجات"]];

function Picture({ image, name }: { image?: string | undefined; name: string }) {
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center overflow-hidden rounded-xl bg-muted font-bold">
      {image ? <img src={image} alt="" loading="lazy" className="size-11 object-cover" /> : name.slice(0, 1)}
    </span>
  );
}

export function ItemsScreen({ locale, unit, menu, side, taken, itemsOnly, tour, onDone, onBack }: {
  locale: Locale;
  unit: string;
  menu: Menu;
  side: ItemSide;
  /** The other side of the same offer: what it took cannot be picked here too. */
  taken?: ItemSide | undefined;
  /** Items one by one only, this many at most (a loyalty gift's items at one price). */
  itemsOnly?: number | undefined;
  /** Its "?", on Your page only. */
  tour?: ReactNode;
  onDone: (side: ItemSide) => void;
  onBack: () => void;
}) {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const [chosen, setChosen] = useState<ItemSide>(side);
  const [search, setSearch] = useState("");
  const count = (categoryId: string) => sideMembers({ scope: "categories", ids: [], categoryIds: [categoryId] }, menu.products).length;
  const toggle = (list: string[], id: string) => list.includes(id) ? list.filter((one) => one !== id) : [...list, id];
  const full = chosen.scope === "items" && chosen.ids.length >= (itemsOnly ?? MAX_DEAL_PRODUCTS);
  const words = search.trim().toLocaleLowerCase();
  const found = menu.products.filter((item) => !words || [item.name.en, item.name.ar].some((name) => name.toLocaleLowerCase().includes(words)));
  // Each item once, under its first category.
  const groups = [...menu.categories.map((category) => ({ id: category.id, title: nameOf(category, locale), items: found.filter((item) => item.categoryIds?.find((id) => menu.categories.some((one) => one.id === id)) === category.id) })),
    { id: "other", title: say("Other", "أخرى"), items: found.filter((item) => !item.categoryIds?.some((id) => menu.categories.some((one) => one.id === id))) }];
  // Saved items the menu no longer has stay in view, so they can be taken off.
  const gone = chosen.ids.filter((id) => !menu.products.some((item) => item.id === id));
  const itemRow = (item: MenuItem) => {
    const on = chosen.ids.includes(item.id), used = taken?.scope === "items" && taken.ids.includes(item.id);
    return (
      <li key={item.id}>
        <button type="button" role="checkbox" aria-checked={on} disabled={(used || full) && !on} data-help="tour.items.item" onClick={() => setChosen({ ...chosen, ids: toggle(chosen.ids, item.id) })}
          className="flex min-h-14 w-full items-center gap-3 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-45">
          <Picture image={item.image} name={nameOf(item, locale)} />
          <span className="grid min-w-0 flex-1">
            <span className="truncate font-semibold">{nameOf(item, locale)}</span>
            <span className="text-sm text-muted-foreground"><bdi>{used ? say("Already in this offer", "موجود في هذا العرض") : item.priceMinor === null ? "" : money(item.priceMinor, unit)}</bdi></span>
          </span>
          <Mark on={on} />
        </button>
      </li>
    );
  };
  const done = !sideChosen(chosen) ? (chosen.scope === "categories" ? say("Pick a category", "اختر فئة") : say("Pick an item", "اختر منتجًا"))
    : chosen.scope === "all" ? say("Use the whole menu", "استخدم القائمة كلها")
    : chosen.scope === "categories" ? say(`Use ${chosen.categoryIds.length} ${chosen.categoryIds.length === 1 ? "category" : "categories"}`, `استخدم الفئات المختارة (${chosen.categoryIds.length})`)
      : say(`Use ${chosen.ids.length === 1 ? "this item" : `these ${chosen.ids.length} items`}`, `استخدم المنتجات المختارة (${chosen.ids.length})`);
  return (
    <Screen testId="items" tour={tour} locale={locale} title={say("On which items?", "على أي منتجات؟")} onBack={onBack}
      footer={<MainButton help="tour.items.done" disabled={!sideChosen(chosen) || (chosen.scope === "all" && taken?.scope === "all")} onClick={() => onDone(chosen)}>{done}</MainButton>}>
      {!itemsOnly && <div data-help="tour.items.tabs" role="tablist" aria-label={say("On which items?", "على أي منتجات؟")} className="grid grid-cols-3 gap-1.5">
        {TABS.map(([scope, en, ar]) => (
          <button key={scope} type="button" role="tab" aria-selected={chosen.scope === scope} disabled={scope === "all" && taken?.scope === "all"} onClick={() => setChosen({ ...chosen, scope })}
            className={cn("min-h-12 rounded-xl px-1 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-45", chosen.scope === scope ? "bg-primary text-primary-foreground" : "bg-muted")}>
            {say(en, ar)}
          </button>
        ))}
      </div>}
      {!menu.products.length && <p className="rounded-xl bg-muted px-3 py-2 text-sm">{say("Your menu has no items yet. Add items under Products first.", "لا توجد منتجات في قائمتك بعد. أضف منتجات من قسم المنتجات أولًا.")}</p>}
      {chosen.scope === "all" && menu.products.length > 0 && (
        <p data-help="tour.items.all" className="rounded-xl bg-muted px-3 py-2 text-sm">
          <b>{say(`All ${menu.products.length} items.`, `كل المنتجات (${menu.products.length}).`)}</b> {say("Items you add later join by themselves.", "المنتجات التي تضيفها لاحقًا تنضم تلقائيًا.")}
        </p>
      )}
      {chosen.scope === "categories" && (
        <>
          <ul className="grid divide-y border-b">
            {menu.categories.map((category) => {
              const on = chosen.categoryIds.includes(category.id), used = taken?.scope === "categories" && taken.categoryIds.includes(category.id);
              return (
                <li key={category.id}>
                  <button type="button" role="checkbox" aria-checked={on} disabled={used && !on} data-help="tour.items.category" onClick={() => setChosen({ ...chosen, categoryIds: toggle(chosen.categoryIds, category.id) })}
                    className="flex min-h-14 w-full items-center gap-3 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-45">
                    <Picture image={category.image} name={nameOf(category, locale)} />
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate font-semibold">{nameOf(category, locale)}</span>
                      <span className="text-sm text-muted-foreground">{used ? say("Already in this offer", "موجود في هذا العرض") : say(`${count(category.id)} items`, `${count(category.id)} منتجات`)}</span>
                    </span>
                    <Mark on={on} />
                  </button>
                </li>
              );
            })}
            {chosen.categoryIds.filter((id) => !menu.categories.some((category) => category.id === id)).map((id) => (
              <li key={id}>
                <button type="button" role="checkbox" aria-checked className="flex min-h-14 w-full items-center justify-between gap-3 text-start font-semibold" onClick={() => setChosen({ ...chosen, categoryIds: toggle(chosen.categoryIds, id) })}>
                  {categoryName(menu, id, locale)}<Mark on />
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{say("New items in a chosen category join by themselves.", "المنتجات الجديدة في الفئة المختارة تنضم تلقائيًا.")}</p>
        </>
      )}
      {chosen.scope === "items" && (
        <>
          <label data-help="tour.items.search" className="relative block">
            <span className="sr-only">{say("Search your menu", "ابحث في قائمتك")}</span>
            <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={say("Search your menu", "ابحث في قائمتك")} className="h-12 rounded-xl ps-9" />
          </label>
          {full && !itemsOnly && <p role="status" className="text-xs text-muted-foreground">{say(`${MAX_DEAL_PRODUCTS} items is the most one by one. Pick categories for more.`, `${MAX_DEAL_PRODUCTS} منتجًا هو الحد الأقصى عند الاختيار منتجًا منتجًا. اختر الفئات للمزيد.`)}</p>}
          {gone.length > 0 && (
            <ul className="grid divide-y border-y">
              {gone.map((id) => (
                <li key={id}>
                  <button type="button" role="checkbox" aria-checked className="flex min-h-12 w-full items-center justify-between gap-3 text-start" onClick={() => setChosen({ ...chosen, ids: toggle(chosen.ids, id) })}>
                    {say("Removed item", "منتج محذوف")}<Mark on />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {groups.filter((group) => group.items.length).map((group) => (
            <section key={group.id} aria-label={group.title}>
              <h2 className="border-b pb-1 text-xs font-semibold text-muted-foreground">{group.title}</h2>
              <ul className="grid divide-y border-b">{group.items.map(itemRow)}</ul>
            </section>
          ))}
          {words && !found.length && <p className="text-sm text-muted-foreground">{say("No item has that name.", "لا يوجد منتج بهذا الاسم.")}</p>}
        </>
      )}
    </Screen>
  );
}
