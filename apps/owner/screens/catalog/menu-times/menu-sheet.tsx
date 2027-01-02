// Owns the window that makes a special menu, changes one or uses one again, in two steps with one button each: when it runs, then its items.
// The Special menu button first opens the occasions to start from (MenuStarts). It makes the answers; the page saves them (menu-form.ts).
import { useEffect, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { arCount, enCount } from "@/apps/shared/plural";
import { MAX_MENU_TIME_NAME, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { TourButton } from "@/apps/owner/ui";
import type { CatalogDraft, Locale } from "../catalog-model";
import { ItemTicks } from "../item-ticks";
import { BottomSheet, DiscardQuestion, SheetFrame, useFocusWrong } from "../sheet-parts";
import { byTheMoon, christmasDates, menuItems, menuProblem, rivalOf, STARTS, timeOfMenu, withDays, withWeekly, type MenuForm, type MenuProblem, type MenuStart } from "./menu-form";
import { modeWords, spanWords, startWords, whenWords } from "./menu-words";
import { newTimeId } from "./model";
import { DayChips, RangeFields, TickChips } from "./time-fields";
import type { Typed } from "./time-sheet";
import { dateWords, hoursWords, say, timeName } from "./words";

const HELP = <TourButton sub="catalog-special-menu" />;

/** What a special menu is for: the window before its two steps. */
export function MenuStarts({ locale, onStart, onClose }: { locale: Locale; onStart: (start: MenuStart) => void; onClose: () => void }) {
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  return <BottomSheet locale={locale} onClose={onClose}><SheetFrame locale={locale} title={say(locale, "A special menu", "قائمة خاصة")} onClose={onClose} tour={HELP}><div className="grid">
    <p className="pb-2 text-sm text-muted-foreground">{say(locale, "For some days only. Your usual menu comes back by itself.", "لأيام معينة فقط، ثم تعود قائمتك المعتادة وحدها.")}</p>
    {STARTS.map((start) => <button key={start} type="button" data-start={start} data-help={start === "days" ? "tour.special.start-days" : start === "ramadan" ? "tour.special.start-ramadan" : start === "dates" ? "tour.special.start-dates" : undefined} onClick={() => onStart(start)}
      className="flex min-h-12 items-center gap-3 border-b py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="min-w-0 flex-1 text-sm font-semibold">{startWords(start, locale)}</span><Next aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </button>)}
  </div></SheetFrame></BottomSheet>;
}

type Props = {
  businessId: string; pageId: string; locale: Locale; pageLanguage: Locale | undefined;
  draft: CatalogDraft; today: string; /** The minute a whole day starts on. */ opens: number;
  /** Null: a new one. */
  time: MenuTime | null; /** The answers it opens with. */ first: MenuForm;
  /** One that ended, used again: saved as it opens too, which runs it again. */ again?: boolean;
  onSave: (time: MenuTime, form: MenuForm) => void; onClose: () => void; onDirty?: ((dirty: boolean) => void) | undefined; typed: RefObject<Typed | null>;
};

export function MenuSheet({ businessId, pageId, locale, pageLanguage, draft, today, opens, time, first, again, onSave, onClose, onDirty, typed }: Props) {
  const [left] = useState(() => typed.current && "menu" in typed.current && typed.current.id === (time?.id ?? null) ? typed.current : null);
  const [form, setForm] = useState<MenuForm>(left?.menu ?? first);
  const [start] = useState(() => left?.start ?? JSON.stringify(first));
  const [onItems, setOnItems] = useState(false);
  const [problem, setProblem] = useState<MenuProblem | null>(null);
  const [rival, setRival] = useState<MenuTime | null>(null);
  const [asked, setAsked] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [id] = useState(() => time?.id ?? newTimeId());
  const boxes = useFocusWrong(asked);
  const dirty = JSON.stringify(form) !== start;
  useEffect(() => { onDirty?.(dirty); }, [dirty]);
  useEffect(() => () => onDirty?.(false), []);
  useEffect(() => { typed.current = dirty ? { id: time?.id ?? null, menu: form, start } : null; }, [form]);
  const done = () => { typed.current = null; onClose(); };
  const close = () => { if (dirty) setLeaving(true); else done(); };

  const made = (): MenuTime => ({ ...timeOfMenu(form, opens, draft, time), id });
  const change = (next: Partial<MenuForm>) => { setProblem(null); setForm((now) => ({ ...now, ...next })); };
  /** Other days or hours may meet another menu: who wins is asked again. */
  const moved = (next: Partial<MenuForm>) => { setRival(null); change({ ...next, winner: null }); };
  const items = menuItems(draft, form.only, time?.id ?? null);
  const chosen = items.products.filter((product) => form.on.includes(product.id) && !items.stuck.has(product.id)).length;
  const canAdd = !form.only || menuItems(draft, false, null).products.length > 0;
  const language = pageLanguage ?? locale;

  function next() {
    const found = menuProblem(form, pageLanguage, today), meets = found || form.winner ? null : rivalOf(draft, made(), today);
    setProblem(found); setRival(meets ?? rival);
    if (found || meets) { setAsked((count) => count + 1); return; }
    setOnItems(true);
  }
  const wrong = rival && !form.winner ? say(locale, `${timeName(rival, "en")} runs on the same days. Choose which one guests see.`, `«${timeName(rival, "ar")}» في الأيام نفسها. اختر أيهما يظهر للعملاء.`)
    : problem && { name: say(locale, "Give it a name.", "اكتب اسمًا لها."), hours: say(locale, "Choose From and To.", "اختر وقت البداية والنهاية."), days: say(locale, "Choose at least one day.", "اختر يومًا واحدًا على الأقل."),
      dates: say(locale, "Choose the first and last day, from today on.", "اختر أول يوم وآخر يوم، من اليوم فصاعدًا.") }[problem.box];
  const title = time ? timeName(time, locale) : form[locale] || form.en || form.ar;
  /** Two answers, one of them on. `help`: its tour part. */
  const either = ({ help }: { help?: string }, label: string, choices: Array<[id: string, name: string]>, on: string, pick: (id: string) => void) => <div data-help={help} className="grid gap-1.5">
    <span className="text-sm font-medium">{label}</span>
    <TickChips label={label} items={choices.map(([key, name]) => ({ id: key, name }))} ticked={[on]} onToggle={pick} />
  </div>;

  const count = enCount(chosen, "item"), countAr = arCount(chosen, ["منتج واحد", "منتجان", "منتجات", "منتجًا"]);
  return <BottomSheet locale={locale} onClose={close}>
    <SheetFrame locale={locale} title={title} onClose={close} tour={HELP} footer={onItems
      ? <Button type="button" size="touch-lg" data-testid="menu-save" data-help="tour.special.save" className="w-full text-base font-semibold" disabled={!chosen} onClick={() => { if (!time || again || dirty) onSave(made(), form); done(); }}>
        {chosen ? say(locale, `Save with ${count}`, `احفظ: ${countAr}`) : say(locale, "Tick its items", "علّم على منتجاتها")}</Button>
      : <>
        {wrong && <p role="alert" className="text-sm text-destructive">{wrong}</p>}
        {rival && either({ help: "tour.special.rival" }, say(locale, "Which one guests see on those days", "أيهما يظهر للعملاء في تلك الأيام"), [["new", say(locale, "This menu", "هذه القائمة")], ["old", timeName(rival, locale)]], form.winner ?? "", (pick) => change({ winner: pick as "new" | "old" }))}
        <Button type="button" size="touch-lg" data-testid="menu-next" data-help="tour.special.next" className="w-full text-base font-semibold" onClick={next}>{say(locale, "Next: its items", "التالي: منتجاتها")}</Button>
      </>}>
      {onItems ? <>
        <div data-help="tour.special.back" className="flex items-center justify-between gap-3">
          <p className="min-w-0 break-words text-sm text-muted-foreground">{whenWords(made(), locale)} · {hoursWords(made(), locale)} · {modeWords(form.only, locale)}</p>
          <Button type="button" variant="ghost" size="touch" data-testid="menu-back" className="shrink-0" onClick={() => setOnItems(false)}>{say(locale, "Change", "تغيير")}</Button>
        </div>
        <ItemTicks businessId={businessId} pageId={pageId} locale={locale} categories={draft.categories} products={items.products} ticked={form.on}
          fixed={(product) => items.stuck.has(product.id) ? { on: false, why: say(locale, "Served all day by its own choice. Change when it is served first.", "يُقدَّم طوال اليوم باختيارك. غيّر وقت تقديمه أولًا.") } : null}
          onToggle={(one) => change({ on: form.on.includes(one) ? form.on.filter((other) => other !== one) : [...form.on, one] })} />
      </> : <div ref={boxes} className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {form.days && <div data-help="tour.special.days" className="grid gap-1.5">
          <span className="text-sm font-medium">{say(locale, "Days", "الأيام")}</span>
          <DayChips locale={locale} days={form.days} onChange={(days) => { setRival(null); setProblem(null); setForm(withDays(form, days, today)); }} />
        </div>}
        {form.occasion === "days" && either(rival ? {} : { help: "tour.special.often" }, say(locale, "How often", "كم مرة"), [["weekly", say(locale, "Every week", "كل أسبوع")], ["once", say(locale, "Next time only", "المرة القادمة فقط")]],
          form.weekly ? "weekly" : "once", (pick) => { setRival(null); setProblem(null); setForm(withWeekly(form, pick === "weekly", today)); })}
        {form.occasion === "christmas" && either({ help: "tour.special.day" }, say(locale, "Which day", "أي يوم"), christmasDates(today).map((date) => [date, dateWords(date, locale)]), form.from === form.to ? form.from : "", (date) => moved({ from: date, to: date }))}
        {!form.weekly && <div data-help="tour.special.dates" className="grid gap-1.5">
          <div className="grid grid-cols-2 gap-2">
            {(["from", "to"] as const).map((key) => <label key={key} className="grid min-w-0 gap-1 text-sm font-medium">
              {key === "from" ? say(locale, "First day", "أول يوم") : say(locale, "Last day", "آخر يوم")}
              <Input type="date" dir="ltr" data-date={key} className="h-11 w-full min-w-0 px-2" value={form[key]} min={key === "to" ? form.from || today : undefined}
                aria-invalid={problem?.box === "dates" ? true : undefined} onChange={(event) => moved({ [key]: event.target.value, ...(key === "from" && !form.to ? { to: event.target.value } : {}) })} />
            </label>)}
          </div>
          {form.from && form.to && form.from <= form.to && <p className="text-sm text-muted-foreground">{spanWords(form, locale)}
            {byTheMoon(form.occasion) && say(locale, ". From the calendar: the moon may move it by a day.", ". حسب التقويم، وقد يغيّرها الهلال يومًا.")}</p>}
        </div>}
        {either({ help: "tour.special.hours" }, say(locale, "Hours", "الساعات"), [["whole", say(locale, "All day", "طوال اليوم")], ["hours", say(locale, "Some hours", "ساعات معينة")]], form.whole ? "whole" : "hours", (pick) => moved({ whole: pick === "whole" }))}
        {!form.whole && form.hours.map(([from, to], at) => <RangeFields key={at} locale={locale} from={from} to={to}
          onChange={(nextFrom, nextTo) => moved({ hours: form.hours.map((pair, index) => index === at ? [nextFrom, nextTo] : pair) })} />)}
        <div data-help="tour.special.mode" className="grid gap-1.5">
          {canAdd && either({}, say(locale, "What guests can order then", "ما يمكن للعملاء طلبه وقتها"), [["only", modeWords(true, locale)], ["added", modeWords(false, locale)]], form.only ? "only" : "added", (pick) => moved({ only: pick === "only" }))}
          <p className="text-sm text-muted-foreground">{form.only ? say(locale, "Guests can order only its items. The rest of your menu waits until it ends.", "يطلب العملاء منتجاتها فقط، وتنتظر بقية قائمتك حتى تنتهي.")
            : say(locale, "Its items join your usual menu.", "تنضم منتجاتها إلى قائمتك المعتادة.")}</p>
        </div>
        <div data-help="tour.special.name" className="grid gap-4">{([language, language === "en" ? "ar" : "en"] as const).map((lang) => <label key={lang} className="grid gap-1 text-sm font-medium">
          {lang === "en" ? say(locale, "Name in English", "الاسم بالإنجليزية") : say(locale, "Name in Arabic", "الاسم بالعربية")}
          <Input dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} data-name={lang} maxLength={MAX_MENU_TIME_NAME} value={form[lang]} className="h-11"
            aria-invalid={problem?.box === "name" && lang === language ? true : undefined} onChange={(event) => change({ [lang]: event.target.value })} />
        </label>)}</div>
      </div>}
    </SheetFrame>
    <DiscardQuestion locale={locale} open={leaving} onKeep={() => setLeaving(false)} onDiscard={done} />
  </BottomSheet>;
}
