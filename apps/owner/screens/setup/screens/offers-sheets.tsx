// Owns the two windows of the setup's "offers" screen: changing one offer (which items, how many, when, the name) and
// making an offer of the owner's own (what the guest must do, what they get). Every change is handed back at once, so what
// is typed is kept. The item picker is the Offers screen's own. Excludes the rules (offers-model.ts) and the list
// (offers.tsx).
import { useState, type ReactNode } from "react";
import { Info, Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { cn } from "@/apps/shared/utils";
import type { OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";
import { boughtSide, givenSide, type DealDraft, type ItemSide } from "../../live-editor/editors/order-deal-builder";
import { composeOwn, type Condition, type Reward } from "../../live-editor/checkout-offers/make-your-own";
import { sideWords, WEEK, type Menu } from "../../live-editor/checkout-offers/offer-model";
import { NumberBox, OpenBox, PercentOrAmount } from "../../live-editor/checkout-offers/parts";
import { ItemsScreen } from "../../live-editor/checkout-offers/pickers";
import type { Locale } from "../../onboarding/types";
import type { ProfileModel } from "../../live-editor/profile-model";
import { CheckoutPicture, summaryMarkup, type Summary } from "./checkout-picture";
import { say, type Lang } from "./menu-model";
import { billOf, exampleLine } from "./offers-bill";
import { offerTitle, repeats, toDeal, type Delivery, type Sections, type Sheet as OfferSheetState } from "./offers-model";
import { SetupSheet } from "./setup-sheet";

const chip = (on: boolean) => cn("min-h-11 rounded-full px-3 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", on ? "bg-foreground text-background" : "bg-muted");

/** The bill in plain rows, when the page's own cart cannot be drawn here. */
function PlainBill({ summary, locale }: { summary: Summary; locale: Lang }) {
  return (
    <div className="grid gap-1 rounded-2xl border p-3 text-sm">
      {[...(summary.lines ?? []).map((line) => ({ label: `${line.name} ×${line.qty}`, value: line.value })), ...summary.rows].map((item, index) => (
        <div key={index} className="flex justify-between gap-3"><span className="min-w-0">{item.label}</span><bdi className="shrink-0 tabular-nums">{item.value}</bdi></div>
      ))}
      <div className="flex justify-between gap-3 border-t pt-1 font-bold"><span>{say({ en: "Total", ar: "الإجمالي" }, locale)}</span><bdi>{summary.total}</bdi></div>
    </div>
  );
}

export function Bill({ summary, locale }: { summary: Summary; locale: Lang }) {
  return <CheckoutPicture target="cart-summary" markup={summaryMarkup(summary, locale)} ratio={0.75} label={say({ en: "The guest's bill", ar: "حساب العميل" }, locale)} fallback={<PlainBill summary={summary} locale={locale} />} />;
}

function Chips<T extends string>({ label, value, options, onPick }: { label: string; value: T | null; options: ReadonlyArray<readonly [T, string]>; onPick: (next: T) => void }) {
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-semibold">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map(([id, words]) => <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onPick(id)} className={chip(value === id)}>{words}</button>)}
      </div>
    </div>
  );
}

type Props = {
  sheet: OfferSheetState;
  /** The other offers, so the same one is not made twice. */
  others: readonly OrderDeal[];
  locale: Locale;
  /** The page's language: the name an offer gets. */
  pageLang: Lang;
  model: ProfileModel;
  menu: Menu;
  sections: Sections;
  unit: string;
  nameUnit: string;
  delivery: Delivery;
  onChange: (sheet: OfferSheetState) => void;
  onSave: (draft: DealDraft) => void;
  onRemove?: (() => void) | undefined;
  onClose: () => void;
};

export function OfferSheet(props: Props) {
  const { sheet, others, locale, pageLang, model, menu, sections, unit, nameUnit, delivery, onChange, onSave, onRemove, onClose } = props;
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const own = sheet.id.startsWith("setup-own-");
  const [picking, setPicking] = useState<"bought" | "given" | null>(null);
  const [tried, setTried] = useState(false);
  const [when, setWhen] = useState<"always" | "days" | "hours">(() => (sheet.draft.days.length ? "days" : sheet.draft.hourFrom ? "hours" : "always"));
  const { draft, answers } = sheet;
  const final = own ? composeOwn(draft, answers) : draft;
  const words = { menu, sections, unit: nameUnit };
  const made = toDeal(final, words, pageLang, locale);
  const repeat = typeof made !== "string" && repeats(made, others, pageLang);
  const set = (change: Partial<DealDraft>) => { setTried(false); onChange({ ...sheet, draft: { ...draft, ...change } }); };

  if (picking) {
    const side = picking === "bought" ? boughtSide(draft) : givenSide(draft);
    const done = (next: ItemSide) => {
      set(picking === "bought" ? { scope: next.scope, productIds: next.ids, categoryIds: next.categoryIds } : { freeScope: next.scope, freeIds: next.ids, freeCategoryIds: next.categoryIds });
      setPicking(null);
    };
    return (
      <Sheet open onOpenChange={(next) => { if (!next) setPicking(null); }}>
        <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto h-[92svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
          <SheetTitle className="sr-only">{t("Which items?", "أي أصناف؟")}</SheetTitle>
          <ItemsScreen locale={locale} unit={unit} menu={menu} side={side} onBack={() => setPicking(null)} onDone={done} />
        </SheetContent>
      </Sheet>
    );
  }

  const box = (key: "buy" | "get" | "pct" | "off" | "min", label: string, suffix?: string, empty?: string) => (
    <NumberBox id={`offer-${key}`} label={label} value={draft[key]} suffix={suffix} empty={empty} onChange={(next) => set({ [key]: next })} />
  );
  const bought = <OpenBox label={t("Which items", "أي أصناف")} value={sideWords(boughtSide(draft), menu, locale)} onPress={() => setPicking("bought")} />;
  const given = <OpenBox label={t("They get", "يحصل على")} value={sideWords(givenSide(draft), menu, locale)} onPress={() => setPicking("given")} />;
  const money = (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">{box("off", t("Money off", "الخصم"), draft.offBy === "pct" ? "%" : unit)}</div>
      <PercentOrAmount value={draft.offBy} unit={unit} label={t("Percent or amount", "نسبة أو مبلغ")} onChange={(offBy) => set({ offBy })} />
    </div>
  );

  let body: ReactNode;
  if (own) {
    const condition = answers.condition ?? "spend";
    const rewards: Array<readonly [Reward, string]> = condition === "buy"
      ? [["next_free", t("The next one free", "القطعة التالية مجانًا")], ["other_free", t("Another item free", "صنف آخر مجانًا")]]
      : [["money", t("Money off", "خصم")], ...(delivery.offered ? [["delivery", t("Free delivery", "توصيل مجاني")] as const] : []),
        ["item", condition === "spend" ? t("Free items", "أصناف مجانية") : t("Percent off items", "خصم على أصناف")]];
    const pickCondition = (next: Condition) => {
      setTried(false);
      const reward: Reward = next === "buy" ? "next_free" : answers.reward === "next_free" || answers.reward === "other_free" || answers.reward === "next_cheaper" || !answers.reward ? "money" : answers.reward;
      const counts = next === "buy" ? { buy: draft.buy === "0" ? "2" : draft.buy, get: draft.get === "0" ? "1" : draft.get } : {};
      onChange({ ...sheet, draft: { ...draft, ...counts }, answers: { condition: next, reward } });
    };
    body = (
      <>
        <Chips<Condition> label={t("1. What must the guest do?", "1. ماذا يفعل العميل؟")} value={condition} onPick={pickCondition}
          options={[["nothing", t("Nothing", "لا شيء")], ["spend", t("Spend an amount", "يطلب بمبلغ")], ["buy", t("Buy some items", "يشتري أصنافًا")]]} />
        {condition === "spend" && box("min", t("Spend at least", "أقل مبلغ للطلب"), unit)}
        {condition === "buy" && <div className="grid grid-cols-[6rem_1fr] gap-2">{box("buy", t("Buy", "يشتري"))}{bought}</div>}
        <Chips<Reward> label={t("2. What do they get?", "2. على ماذا يحصل؟")} value={answers.reward} options={rewards}
          onPick={(reward) => { setTried(false); onChange({ ...sheet, answers: { condition, reward } }); }} />
        {answers.reward === "money" && money}
        {answers.reward === "next_free" && box("get", t("How many free", "عدد المجاني"))}
        {answers.reward === "other_free" && <div className="grid grid-cols-[6rem_1fr] gap-2">{box("get", t("Free", "مجانًا"))}{given}</div>}
        {answers.reward === "item" && (condition === "nothing" ? <div className="grid grid-cols-[6rem_1fr] gap-2">{box("pct", t("Off", "الخصم"), "%")}{bought}</div> : bought)}
      </>
    );
  } else if (draft.kind === "buy_get") {
    const main = sections.main;
    const onMain = draft.scope === "categories" && draft.categoryIds.length === 1 && draft.categoryIds[0] === main;
    const kind = main ? sections.kinds[main] : undefined;
    const category = menu.categories.find((entry) => entry.id === main);
    const all = kind === "coffee" ? t("All coffee", "كل القهوة") : kind === "drinks" ? t("All drinks", "كل المشروبات") : category?.name[locale] || category?.name.en || category?.name.ar || "";
    body = (
      <>
        <Chips label={t("Which items count?", "ما الأصناف المحسوبة؟")} value={onMain ? "all" : "some"}
          options={[["all", all], ["some", t("Choose items", "اختر أصنافًا")]] as const}
          onPick={(next) => { if (next === "all" && main) set({ scope: "categories", categoryIds: [main], productIds: [] }); else setPicking("bought"); }} />
        {!onMain && bought}
        {draft.other && given}
        <div className="grid gap-1.5">
          <p className="text-sm font-semibold">{t("Buy and get", "اشترِ واحصل")}</p>
          <div className={cn("grid gap-2", draft.free ? "grid-cols-2" : "grid-cols-3")}>
            {box("buy", t("Buy", "يشتري"))}
            {box("get", draft.free ? t("Free", "مجانًا") : t("Gets", "يحصل على"))}
            {!draft.free && box("pct", t("Off", "الخصم"), "%")}
          </div>
        </div>
      </>
    );
  } else if (draft.kind === "order_off") {
    body = <>{money}{box("min", t("On orders from", "على الطلبات من"), unit, t("Any order", "أي طلب"))}</>;
  } else {
    body = box("min", t("On orders from", "على الطلبات من"), unit, t("Any order", "أي طلب"));
  }

  const pickWhen = (next: "always" | "days" | "hours") => {
    setWhen(next);
    if (next === "always") set({ days: [], hourFrom: "", hourTo: "", from: "", to: "" });
    else if (next === "days") set({ hourFrom: "", hourTo: "" });
    else set({ days: [], hourFrom: draft.hourFrom || "15:00", hourTo: draft.hourTo || "17:00" });
  };
  const time = (key: "hourFrom" | "hourTo", label: string) => (
    <label className="grid min-w-0 gap-1 text-sm font-semibold">{label}
      <input type="time" dir="ltr" value={draft[key]} onChange={(event) => set({ [key]: event.currentTarget.value })} className="min-h-12 w-full min-w-0 rounded-xl border-2 bg-transparent px-3 text-base font-bold outline-none focus:border-foreground" />
    </label>
  );
  const preview = typeof made === "string" ? null : made;

  return (
    <SetupSheet open locale={locale} title={own ? t("Make your own offer", "أنشئ عرضك الخاص") : offerTitle(draft, words, locale)} onClose={onClose}>
      {body}
      {!own && (
        <>
          <Chips label={t("When", "متى")} value={when} onPick={pickWhen}
            options={[["always", t("Every day", "كل يوم")], ["days", t("Some days", "أيام محددة")], ["hours", t("Some hours", "ساعات محددة")]] as const} />
          {when === "days" && (
            <div className="flex flex-wrap gap-1.5">
              {WEEK.map((entry) => {
                const on = draft.days.includes(entry.day);
                return <button key={entry.day} type="button" role="checkbox" aria-checked={on} onClick={() => set({ days: on ? draft.days.filter((day) => day !== entry.day) : [...draft.days, entry.day] })} className={chip(on)}>{entry.short[locale === "ar" ? 1 : 0]}</button>;
              })}
            </div>
          )}
          {when === "hours" && <div className="grid grid-cols-2 gap-2">{time("hourFrom", t("From", "من"))}{time("hourTo", t("To", "إلى"))}</div>}
        </>
      )}
      {(!own || !sheet.isNew) && (
        <label className="grid gap-1">
          <span className="text-sm font-semibold">{t("Name guests see", "الاسم الذي يراه العميل")}</span>
          <span className="flex min-h-13 items-center gap-2 rounded-xl border-2 px-3 focus-within:border-foreground">
            <input value={draft.name} size={1} maxLength={40} dir={draft.name ? "auto" : pageLang === "ar" ? "rtl" : "ltr"} placeholder={offerTitle(final, words, pageLang)} onChange={(event) => set({ name: event.currentTarget.value })}
              className="min-w-0 flex-1 bg-transparent py-2 text-base font-bold outline-none placeholder:text-foreground/70" />
            <Pencil aria-hidden="true" className="size-5 shrink-0" />
          </span>
          {!draft.name && <span className="text-xs text-muted-foreground">{t("You can leave ours.", "يمكنك ترك اسمنا.")}</span>}
        </label>
      )}
      {preview && (own
        ? <Bill summary={billOf([preview], false, model, menu, locale, unit)} locale={locale} />
        : (
          <p className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><bdi>{exampleLine(final, words, delivery, locale)}</bdi>
          </p>
        ))}
      {repeat && <p role="status" data-offer-repeat className="text-sm text-destructive">{t("You already have this offer in your list. Change something to make a new one.", "هذا العرض موجود في قائمتك بالفعل. غيّر شيئًا لتنشئ عرضًا جديدًا.")}</p>}
      {tried && typeof made === "string" && <p role="alert" className="text-sm text-destructive">{made}</p>}
      <Button type="button" size="touch-lg" className="w-full text-base font-semibold" disabled={repeat} onClick={() => { if (typeof made === "string") setTried(true); else onSave(final); }}>
        {t("Save offer", "احفظ العرض")}
      </Button>
      {onRemove && <Button type="button" variant="ghost" size="touch" className="w-full text-destructive" onClick={onRemove}>{t("Remove this offer", "احذف هذا العرض")}</Button>}
    </SetupSheet>
  );
}
