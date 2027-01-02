// Owns the screens around the cards: the list of offers with their switches, "What do you want to give?", "Which one?"
// and what happens when two money-off offers meet. Excludes the cards (offer-card.tsx), "Make your own"
// (make-your-own.tsx) and saving (offers-screen.tsx).
import type { ReactNode } from "react";
import { Gift, Percent, Plus } from "lucide-react";
import { MAX_ORDER_DEALS } from "@/workers/phase1-foundation/src/domain/order-deals";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { Switch } from "../editors/controls";
import type { Shortcut } from "../editors/order-deal-builder";
import { MopedIcon } from "./moped-icon";
import { ChoiceCard, ClosedLine, GoCard, MainButton, Screen } from "./parts";

export type OfferRow = { id: string; title: string; state: string; warning?: string | undefined; on: boolean };

export const stackingWords = (bestOnly: boolean, locale: Locale) => bestOnly ? pick(locale, "Only the bigger one", "الأكبر فقط") : pick(locale, "Guest gets both", "يحصل على الاثنين");

export function OfferList({ locale, rows, bestOnly, onBack, onOpen, onSwitch, onNew, onStacking, note, footer, justSaved }: {
  locale: Locale;
  rows: OfferRow[];
  bestOnly: boolean;
  onBack: () => void;
  onOpen: (id: string) => void;
  onSwitch: (id: string, on: boolean) => void;
  onNew: () => void;
  onStacking: () => void;
  note?: string | undefined;
  footer?: ReactNode;
  /** An offer was saved on this visit: a lesson that made the last one goes on to Publish. */
  justSaved?: boolean;
}) {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const full = rows.length >= MAX_ORDER_DEALS;
  const add = <MainButton help="offers.new" disabled={full} onClick={onNew}><Plus aria-hidden="true" />{say("New offer", "عرض جديد")}</MainButton>;
  return (
    <Screen testId="list" tour={<TourButton sub="page-offers" />} locale={locale} title={say("What do guests get when they order?", "على ماذا يحصل العميل عندما يطلب؟")} onBack={onBack} footer={footer}>
      {note && <p role="status" className="rounded-xl bg-muted px-3 py-2 text-sm">{note}</p>}
      {rows.length === 0 ? (
        <div data-help="tour.deals.empty" className="grid gap-1 py-6 text-center">
          <p className="text-lg font-bold">{say("No offers yet", "لا توجد عروض بعد")}</p>
          <p className="text-sm text-muted-foreground">{say("For example: a guest who spends 300 EGP or more gets 10% off.", "مثلًا: العميل الذي يطلب بمبلغ 300 ج.م أو أكثر يحصل على خصم 10%.")}</p>
        </div>
      ) : (
        <ul className="grid divide-y border-b">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-2">
              <button type="button" data-help="offers.row" onClick={() => onOpen(row.id)}
                className="grid min-h-17 min-w-0 flex-1 content-center py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted">
                <span dir="auto" className="truncate text-start font-bold rtl:text-right">{row.title}</span>
                <span className="text-sm text-muted-foreground">{row.state}</span>
                {row.warning && <span className="text-xs text-muted-foreground">{row.warning}</span>}
              </button>
              <span data-help="tour.deals.switch" className="shrink-0"><Switch checked={row.on} onCheckedChange={(on) => onSwitch(row.id, on)} label={say(`Offer on: ${row.title}`, `تشغيل العرض: ${row.title}`)} /></span>
            </li>
          ))}
        </ul>
      )}
      {full && <p data-help={justSaved ? undefined : "offers.full"} className="rounded-xl bg-muted px-3 py-2 text-sm">{say(`You have ${MAX_ORDER_DEALS} offers, the most there can be. Delete one to add another.`, `لديك ${MAX_ORDER_DEALS} عرضًا، وهو الحد الأقصى. احذف عرضًا لتضيف غيره.`)}</p>}
      {add}
      {rows.length > 0 && <ClosedLine help="tour.deals.both" label={say("Two money-off offers on one order", "عرضا خصم على طلب واحد")} value={stackingWords(bestOnly, locale)} onPress={onStacking} />}
    </Screen>
  );
}

export function KindScreen({ locale, unit, onBack, onPick }: { locale: Locale; unit: string; onBack: () => void; onPick: (kind: "money" | "delivery" | "items" | "own") => void }) {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  return (
    <Screen testId="kinds" tour={<TourButton sub="page-offer-kinds" />} locale={locale} title={say("What do you want to give?", "ماذا تريد أن تقدم؟")} onBack={onBack}>
      <div className="grid gap-3">
        <GoCard help="offers.money" icon={<Percent className="size-6" />} title={say("Money off the order", "خصم على الطلب")} line={say("An order of 320 becomes 288", "طلب بمبلغ 320 يصبح 288")} onPress={() => onPick("money")} />
        <GoCard help="tour.deals.delivery" icon={<MopedIcon className="size-7" />} title={say("Free delivery", "توصيل مجاني")} line={say(`Delivery of 20 ${unit} becomes free`, `توصيل بمبلغ 20 ${unit} يصبح مجانيًا`)} onPress={() => onPick("delivery")} />
        <GoCard help="tour.deals.items" icon={<Gift className="size-6" />} title={say("Free or cheaper items", "منتجات مجانية أو أرخص")} line={say("3 coffees, pay for 2", "3 قهوة وتدفع ثمن 2")} onPress={() => onPick("items")} />
        <GoCard help="tour.deals.own" dashed icon={<Plus className="size-6" />} title={say("Make your own", "اصنع عرضك")} line={say("Pick what they do and what they get", "اختر ما يفعله العميل وما يحصل عليه")} onPress={() => onPick("own")} />
      </div>
    </Screen>
  );
}

const READY: Array<{ shortcut: Shortcut; mark: { help: string }; title: [string, string]; line: [string, string] }> = [
  { shortcut: "buy_get", mark: { help: "tour.which.buy-get" }, title: ["Buy 2, get 1 free", "اشترِ 2 واحصل على 1 مجانًا"], line: ["3 coffees, pay for 2", "3 قهوة وتدفع ثمن 2"] },
  { shortcut: "buy_other", mark: { help: "tour.which.other" }, title: ["Buy one, get another item free", "اشترِ واحصل على منتج آخر مجانًا"], line: ["Buy a coffee, get a free cookie", "اشترِ قهوة واحصل على كوكيز مجانًا"] },
  { shortcut: "second_half", mark: { help: "tour.which.second" }, title: ["Second one at half price", "الثاني بنصف السعر"], line: ["2 coffees of 70: pay 105", "2 قهوة بسعر 70: تدفع 105"] },
  { shortcut: "items_off", mark: { help: "tour.which.percent" }, title: ["Percent off some items", "خصم على منتجات معينة"], line: ["20% off: a coffee of 70 is 56", "خصم 20%: قهوة بسعر 70 تصبح 56"] },
  { shortcut: "free_gift", mark: { help: "tour.which.gift" }, title: ["Free gift from an order size", "هدية مجانية عند مبلغ معين"], line: ["Spend 400, get a free cookie", "اطلب بمبلغ 400 واحصل على كوكيز مجانًا"] },
];

export function WhichScreen({ locale, onBack, onPick }: { locale: Locale; onBack: () => void; onPick: (shortcut: Shortcut) => void }) {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  return (
    <Screen testId="which" tour={<TourButton sub="page-offer-which" />} locale={locale} title={say("Which one?", "أي عرض؟")} onBack={onBack}>
      <div className="grid gap-3">
        {READY.map(({ shortcut, mark, title, line }) => <GoCard key={shortcut} help={mark.help} title={say(...title)} line={say(...line)} onPress={() => onPick(shortcut)} />)}
      </div>
    </Screen>
  );
}

export function StackingScreen({ locale, example, bestOnly, onPick, onBack, onDone, doneWords, busy, note, saves }: {
  locale: Locale;
  /** The two offers that meet, worked out both ways; absent when no two can. */
  example?: { amount: string; first: string; second: string; both: string; bigger: string } | undefined;
  bestOnly: boolean;
  onPick: (bestOnly: boolean) => void;
  onBack: () => void;
  onDone: () => void;
  doneWords: string;
  busy: boolean;
  /** Its button saves the offer being made. */
  saves?: boolean;
  /** Why the save did not go through, above the button. */
  note?: ReactNode;
}) {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const title = example ? say("A guest can fit both. What should happen?", "قد ينطبق العرضان معًا. ماذا يحدث؟") : say("Two money-off offers on one order", "عرضا خصم على طلب واحد");
  return (
    <Screen testId="stacking" tour={<TourButton sub="page-offer-both" />} help={saves ? "offers.editor" : undefined} locale={locale} title={title} onBack={onBack} footer={<>{note}<MainButton {...(saves ? { help: "offers.save" } : { help: "tour.both.done" })} busy={busy} onClick={onDone}>{doneWords}</MainButton></>}>
      {example && <p className="text-sm">{say(`An order of ${example.amount} fits “${example.first}” and “${example.second}”.`, `طلب بمبلغ ${example.amount} ينطبق عليه «${example.first}» و«${example.second}».`)}</p>}
      <div role="radiogroup" aria-label={title} className="grid gap-2">
        <ChoiceCard help="tour.both.both" on={!bestOnly} title={say("They get both", "يحصل على الاثنين")} line={example?.both} onPress={() => onPick(false)} />
        <ChoiceCard help="tour.both.bigger" on={bestOnly} title={say("Only the bigger one", "الأكبر فقط")} line={example?.bigger} onPress={() => onPick(true)} />
      </div>
      <p className="text-xs text-muted-foreground">{say("This is for all your money-off offers. Free delivery and item offers always come on top.", "هذا يشمل كل عروض الخصم على الطلب. التوصيل المجاني وعروض المنتجات تُضاف دائمًا.")}</p>
    </Screen>
  );
}
