// Owns "Make your own": what must the guest do, what do they get (only offers the cart can run), the sentence to check,
// and the offer those two answers make. Excludes the closed lines' screens (pickers.tsx), the add up question
// (offer-list.tsx) and saving.
import { readHundredths, readWhole } from "@/apps/owner/number-text";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { boughtSide, dealNumberProblems, givenSide, sideChosen, type DealDraft } from "../editors/order-deal-builder";
import { CardClosedLines, type CardContext, type CardLine } from "./offer-card";
import { exampleBill, money, sideWords } from "./offer-model";
import { ChoiceCard, ClosedLine, ExampleBill, MainButton, NumberBox, OpenBox, PercentOrAmount, Screen } from "./parts";

/** One tour for its three steps: it tells what the step on screen asks. */
const HELP = <TourButton sub="page-offer-own" />;

export type Condition = "nothing" | "spend" | "buy";
export type Reward = "money" | "delivery" | "item" | "next_free" | "other_free" | "next_cheaper";
/** What the two questions answered. The boxes the answers need are typed straight into the draft. */
export type Answers = { condition: Condition | null; reward: Reward | null };
export const NO_ANSWERS: Answers = { condition: null, reward: null };

/** The offer the answers make: the draft's typed values, set into the shape the cart runs. */
export function composeOwn(draft: DealDraft, { condition, reward }: Answers): DealDraft {
  const base: DealDraft = { ...draft, min: condition === "spend" ? draft.min : "", minAfter: condition === "spend" && draft.minAfter };
  if (reward === "money") return { ...base, kind: "order_off", minAfter: false };
  if (reward === "delivery") return { ...base, kind: "free_delivery", modes: [], minAfter: false };
  const items: DealDraft = { ...base, kind: "buy_get" };
  // After "nothing" an item reward is a percent off only, never every item free.
  if (reward === "item") return condition === "nothing" ? { ...items, buy: "0", get: "0", other: false, free: false }
    : { ...items, buy: "0", get: "1", other: false };
  return { ...items, other: reward === "other_free", free: reward !== "next_cheaper" };
}

export function firstAnswered(draft: DealDraft, { condition }: Answers): boolean {
  if (condition === "nothing") return true;
  if (condition === "spend") return (readHundredths(draft.min) ?? 0) > 0;
  const buy = readWhole(draft.buy);
  return condition === "buy" && typeof buy === "number" && buy >= 1 && buy <= 9 && sideChosen(boughtSide(draft));
}

export function secondAnswered(draft: DealDraft, answers: Answers, locale: Locale): boolean {
  if (!answers.reward) return false;
  const made = composeOwn(draft, answers);
  if (Object.keys(dealNumberProblems(made, locale)).length) return false;
  if (answers.reward === "item") return sideChosen(boughtSide(made));
  return answers.reward !== "other_free" || sideChosen(givenSide(made));
}

const symbol = (draft: DealDraft, unit: string) => draft.offBy === "pct" ? `${draft.off || "…"}%` : `${draft.off || "…"} ${unit}`;

/** The offer said in one sentence; the bold parts are the owner's own values. */
export function ownSentence(draft: DealDraft, answers: Answers, ctx: CardContext): Array<string | { bold: string }> {
  const { locale, unit, menu } = ctx;
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const { condition, reward } = answers;
  const items = sideWords(boughtSide(draft), menu, locale), other = sideWords(givenSide(draft), menu, locale);
  const who: Array<string | { bold: string }> = condition === "spend"
    ? [say("A guest who spends ", "العميل الذي يطلب بمبلغ "), { bold: money(readHundredths(draft.min) ?? 0, unit) }, say(" or more", " أو أكثر")]
    : condition === "buy" ? [say("A guest who buys ", "العميل الذي يشتري "), { bold: say(`${draft.buy} of ${items}`, `${draft.buy} من ${items}`) }]
      : [say("Every guest", "كل عميل")];
  if (!reward) return [...who, say(" gets…", " يحصل على…")];
  const what = reward === "money" ? say(`${symbol(draft, unit)} off`, `خصم ${symbol(draft, unit)}`)
    : reward === "delivery" ? say("free delivery", "توصيل مجاني")
      : reward === "item" ? condition === "nothing" || !draft.free ? say(`${draft.pct || "…"}% off ${items}`, `خصم ${draft.pct || "…"}% على ${items}`) : say(`a free item: ${items}`, `منتجًا مجانيًا: ${items}`)
        : reward === "next_free" ? say("the next one free", "الواحد التالي مجانًا")
          : reward === "other_free" ? say(`a free item: ${other}`, `منتجًا مجانيًا: ${other}`)
            : say(`the next one at ${draft.pct || "…"}% off`, `الواحد التالي بخصم ${draft.pct || "…"}%`);
  return [...who, say(" gets ", " يحصل على "), { bold: what }, "."];
}

function Sentence({ parts }: { parts: Array<string | { bold: string }> }) {
  return <p data-help="tour.own.sentence" className="rounded-xl bg-muted px-3 py-2">{parts.map((part, index) => typeof part === "string" ? part : <b key={index}>{part.bold}</b>)}</p>;
}

type Shared = { draft: DealDraft; answers: Answers; ctx: CardContext; edit: (change: Partial<DealDraft>) => void; open: (line: CardLine) => void; onBack: () => void; onNext: () => void };

export function FirstQuestion({ draft, answers, ctx, edit, open, onBack, onNext, answer }: Shared & { answer: (condition: Condition) => void }) {
  const { locale, unit, menu } = ctx;
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const problems = dealNumberProblems({ ...draft, kind: "buy_get" }, locale);
  return (
    <Screen testId="own1" tour={HELP} locale={locale} note={say("1 of 2", "1 من 2")} title={say("What must the guest do?", "ماذا يجب أن يفعل العميل؟")} onBack={onBack}
      footer={<MainButton help="tour.own.next" disabled={!firstAnswered(draft, answers)} onClick={onNext}>{say("Next", "التالي")}</MainButton>}>
      <div role="radiogroup" aria-label={say("What must the guest do?", "ماذا يجب أن يفعل العميل؟")} className="grid gap-2">
        <ChoiceCard help="tour.own.nothing" on={answers.condition === "nothing"} title={say("Nothing", "لا شيء")} line={say("Every order gets the offer", "كل طلب يحصل على العرض")} onPress={() => answer("nothing")} />
        <ChoiceCard help="tour.own.spend" on={answers.condition === "spend"} title={say("Spend an amount", "يطلب بمبلغ معين")} line={say(`Example: spend 300 ${unit}`, `مثال: طلب بمبلغ 300 ${unit}`)} onPress={() => answer("spend")}>
          <NumberBox id="offer-min" label="" suffix={unit} value={draft.min} error={draft.min.trim() ? problems.min : undefined} empty={say("Amount", "المبلغ")} onChange={(min) => edit({ min })} />
        </ChoiceCard>
        <ChoiceCard help="tour.own.buy" on={answers.condition === "buy"} title={say("Buy some items", "يشتري منتجات معينة")} line={say("Example: buy 2 coffees", "مثال: يشتري 2 قهوة")} onPress={() => answer("buy")}>
          <NumberBox id="offer-buy" label={say("How many", "العدد")} value={draft.buy} error={draft.buy.trim() ? problems.buy : undefined} onChange={(buy) => edit({ buy })} />
          <OpenBox label={say("Which items", "أي منتجات")} value={sideWords(boughtSide(draft), menu, locale)} onPress={() => open("items")} />
        </ChoiceCard>
      </div>
    </Screen>
  );
}

export function SecondQuestion({ draft, answers, ctx, edit, open, onBack, onNext, answer }: Shared & { answer: (reward: Reward) => void }) {
  const { locale, unit, menu } = ctx;
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const made = composeOwn(draft, answers);
  const problems = dealNumberProblems(made, locale);
  const nothing = answers.condition === "nothing";
  const percent = <NumberBox id="offer-pct" label={say("Percent off", "نسبة الخصم")} suffix="%" value={draft.pct} error={draft.pct.trim() ? problems.pct : undefined} onChange={(pct) => edit({ pct })} />;
  const pickItems = (label: string, line: "items" | "given") => (
    <OpenBox label={label} value={sideWords(line === "items" ? boughtSide(draft) : givenSide(draft), menu, locale)} onPress={() => open(line)} />
  );
  return (
    <Screen testId="own2" tour={HELP} locale={locale} note={say("2 of 2", "2 من 2")} title={say("What do they get?", "على ماذا يحصل؟")} onBack={onBack}
      footer={<MainButton help="tour.own.next" disabled={!secondAnswered(draft, answers, locale)} onClick={onNext}>{say("Next", "التالي")}</MainButton>}>
      <Sentence parts={ownSentence(draft, { ...answers, reward: null }, ctx)} />
      {answers.condition === "buy" ? (
        <>
          <p className="text-sm text-muted-foreground">{say("After buying items, the reward is an item.", "بعد شراء المنتجات تكون المكافأة منتجًا.")}</p>
          <div role="radiogroup" aria-label={say("What do they get?", "على ماذا يحصل؟")} className="grid gap-2">
            <ChoiceCard help="tour.own.next-free" on={answers.reward === "next_free"} title={say("The next one free", "الواحد التالي مجانًا")} line={say("Buy 2, the 3rd is free", "يشتري 2 والثالث مجانًا")} onPress={() => answer("next_free")}>
              <NumberBox id="offer-get" label={say("How many free", "العدد المجاني")} value={draft.get} error={problems.get} onChange={(get) => edit({ get })} />
            </ChoiceCard>
            <ChoiceCard help="tour.own.other-free" on={answers.reward === "other_free"} title={say("A different item free", "منتج آخر مجانًا")} line={say("Buy 2 coffees, get a free cookie", "يشتري 2 قهوة ويحصل على كوكيز مجانًا")} onPress={() => answer("other_free")}>
              {pickItems(say("They get", "يحصل على"), "given")}
              <NumberBox id="offer-get" label={say("How many free", "العدد المجاني")} value={draft.get} error={problems.get} onChange={(get) => edit({ get })} />
            </ChoiceCard>
            <ChoiceCard help="tour.own.next-cheaper" on={answers.reward === "next_cheaper"} title={say("The next one cheaper", "الواحد التالي أرخص")} line={say("The 3rd at half price", "الثالث بنصف السعر")} onPress={() => answer("next_cheaper")}>
              {percent}
              <NumberBox id="offer-get" label={say("How many cheaper", "العدد الأرخص")} value={draft.get} error={problems.get} onChange={(get) => edit({ get })} />
            </ChoiceCard>
          </div>
        </>
      ) : (
        <div role="radiogroup" aria-label={say("What do they get?", "على ماذا يحصل؟")} className="grid gap-2">
          <ChoiceCard help="tour.own.money" on={answers.reward === "money"} title={say("Money off the order", "خصم على الطلب")} line={say("10% off: 350 becomes 315", "خصم 10%: مبلغ 350 يصبح 315")} onPress={() => answer("money")}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <NumberBox id="offer-off" label="" value={draft.off} suffix={draft.offBy === "pct" ? undefined : unit} error={draft.off.trim() ? problems.off : undefined}
                  empty={draft.offBy === "pct" ? say("Percent", "النسبة") : say("Amount", "المبلغ")} onChange={(off) => edit({ off })} />
              </div>
              <PercentOrAmount value={draft.offBy} unit={unit} label={say("Percent or amount", "نسبة أو مبلغ")} onChange={(offBy) => edit({ offBy })} />
            </div>
          </ChoiceCard>
          <ChoiceCard help="tour.own.delivery" on={answers.reward === "delivery"} title={say("Free delivery", "توصيل مجاني")} line={say("Delivery of 20 becomes free", "توصيل بمبلغ 20 يصبح مجانيًا")} onPress={() => answer("delivery")} />
          <ChoiceCard help="tour.own.item" on={answers.reward === "item"} title={nothing ? say("A cheaper item", "منتج أرخص") : say("A free or cheaper item", "منتج مجاني أو أرخص")}
            line={nothing ? say("Example: 20% off coffee", "مثال: خصم 20% على القهوة") : say("Example: a free cookie", "مثال: كوكيز مجانية")} onPress={() => answer("item")}>
            {pickItems(say("Which items", "أي منتجات"), "items")}
            {!nothing && (
              <div role="radiogroup" aria-label={say("Free or cheaper", "مجاني أو أرخص")} className="grid grid-cols-2 gap-2">
                {[true, false].map((free) => (
                  <button key={String(free)} type="button" role="radio" aria-checked={draft.free === free} onClick={() => edit({ free, ...(!free && !draft.pct ? { pct: "50" } : {}) })}
                    className={`min-h-11 rounded-xl text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${draft.free === free ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                    {free ? say("Free", "مجانًا") : say("Percent off", "خصم بنسبة")}
                  </button>
                ))}
              </div>
            )}
            {(nothing || !draft.free) && percent}
          </ChoiceCard>
        </div>
      )}
    </Screen>
  );
}

export function CheckOwn({ draft, answers, ctx, open, onBack, onSave, saving, stacking, onStacking, warning, problem }: Omit<Shared, "edit" | "onNext"> & {
  onSave: () => void;
  saving: boolean;
  /** The words for "With other offers", shown only when another money-off offer can meet this one. */
  stacking?: string | undefined;
  onStacking: () => void;
  warning?: string | undefined;
  problem?: string | undefined;
}) {
  const say = (en: string, ar: string) => pick(ctx.locale, en, ar);
  const made = composeOwn(draft, answers);
  const bill = exampleBill(made, ctx.menu, ctx.locale, ctx.unit, ctx.deliveryFeeMinor);
  return (
    <Screen testId="check" tour={HELP} locale={ctx.locale} title={say("Is this what you want?", "هل هذا ما تريده؟")} onBack={onBack}
      footer={<>
        {problem && <p role="alert" className="text-center text-sm text-destructive">{problem}</p>}
        <MainButton busy={saving} help="offers.save" onClick={onSave}>{saving ? say("Saving…", "جارٍ الحفظ…") : say("Save offer", "حفظ العرض")}</MainButton>
      </>}>
      <div className="text-lg"><Sentence parts={ownSentence(draft, answers, ctx)} /></div>
      {bill && <ExampleBill bill={bill} />}
      {warning && <p role="status" className="rounded-xl bg-muted px-3 py-2 text-sm">{warning}</p>}
      <div className="mt-auto pt-2">
        <CardClosedLines draft={made} ctx={ctx} open={open} types={made.kind !== "free_delivery"} />
        {stacking && <ClosedLine help="tour.deals.both" label={say("With other offers", "مع العروض الأخرى")} value={stacking} onPress={onStacking} />}
      </div>
    </Screen>
  );
}
