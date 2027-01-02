// Owns the one card an offer is made and changed in: the guest's example bill on top, only the boxes that kind of offer
// needs, then closed lines for the rare things. Excludes the screens those lines open (pickers.tsx), "Make your own"
// (make-your-own.tsx) and saving (offers-screen.tsx).
import { useState } from "react";
import { pick, type Locale } from "../copy";
import { Switch } from "../editors/controls";
import { boughtSide, dealNumberProblems, givenSide, type DealDraft } from "../editors/order-deal-builder";
import { autoName, exampleBill, itemName, modeWords, sideWords, whenWords, type CardShape, type Menu } from "./offer-model";
import { ClosedLine, ExampleBill, NumberBox, OpenBox, PercentOrAmount } from "./parts";

export type CardLine = "when" | "types" | "name" | "items" | "given";

export type CardContext = {
  locale: Locale;
  /** The guest page's language: the name guests read is filled in it. */
  language: Locale;
  unit: string;
  /** The currency as the guest page writes it, for the filled name. */
  nameUnit: string;
  menu: Menu;
  deliveryFeeMinor: number;
};

export function cardTitle(shape: CardShape, draft: DealDraft, locale: Locale): string {
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const buy = draft.buy || "…", get = draft.get || "…";
  if (shape === "money") return say("How much do they get off?", "كم مقدار الخصم؟");
  if (shape === "delivery") return say("Free delivery from how much?", "التوصيل مجاني من أي مبلغ؟");
  if (shape === "gift") return say("Free gift from an order size", "هدية مجانية عند مبلغ معين");
  if (shape === "items_off") return say("Percent off some items", "خصم على منتجات معينة");
  if (shape === "items") return say("Free or cheaper items", "منتجات مجانية أو أرخص");
  if (shape === "buy_other" && draft.free && draft.buy === "1" && draft.get === "1") return say("Buy one, get another free", "اشترِ واحدًا واحصل على آخر مجانًا");
  if (draft.free) return say(`Buy ${buy}, get ${get} free`, `اشترِ ${buy} واحصل على ${get} مجانًا`);
  if (shape === "buy_same" && draft.buy === "1" && draft.get === "1" && draft.pct === "50") return say("Second one at half price", "الثاني بنصف السعر");
  return say(`Buy ${buy}, get ${get} at ${draft.pct || "…"}% off`, `اشترِ ${buy} واحصل على ${get} بخصم ${draft.pct || "…"}%`);
}

/** The minimum amount, its box or its closed line, and whether it counts after other discounts. */
function Minimum({ draft, ctx, edit, label, big, hint, error, help }: {
  draft: DealDraft; ctx: CardContext; edit: (change: Partial<DealDraft>) => void; label: string; big?: boolean; hint?: string; error?: string | undefined; help?: string;
}) {
  const say = (en: string, ar: string) => pick(ctx.locale, en, ar);
  return (
    <>
      <NumberBox id="offer-min" help={help} label={label} big={Boolean(big)} suffix={ctx.unit} value={draft.min} empty={say("Every order", "كل الطلبات")}
        error={error} hint={hint} onChange={(min) => edit({ min })} />
      {draft.kind === "buy_get" && draft.min.trim() !== "" && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span>{say(`Count ${draft.min} after other discounts`, `احسب ${draft.min} بعد الخصومات الأخرى`)}</span>
          <Switch checked={draft.minAfter} onCheckedChange={(minAfter) => edit({ minAfter })} label={say("Count the total after other discounts", "احسب الإجمالي بعد الخصومات الأخرى")} />
        </div>
      )}
    </>
  );
}

export function OfferCardBody({ shape, draft, ctx, edit, open, warning }: {
  shape: CardShape;
  draft: DealDraft;
  ctx: CardContext;
  edit: (change: Partial<DealDraft>) => void;
  open: (line: CardLine) => void;
  warning?: string | undefined;
}) {
  const { locale, unit, menu } = ctx;
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const problems = dealNumberProblems(draft, locale);
  const bill = exampleBill(draft, menu, locale, unit, ctx.deliveryFeeMinor);
  const bought = boughtSide(draft), given = givenSide(draft);
  const box = (id: "buy" | "get", label: string) => (
    <NumberBox id={`offer-${id}`} label={label} value={draft[id]} error={problems[id]} onChange={(next) => edit({ [id]: next })} />
  );
  const percent = (big: boolean) => (
    <NumberBox id="offer-pct" {...(shape === "buy_other" ? {} : { help: "tour.deal.percent" })} label={say("Percent off", "نسبة الخصم")} big={big} suffix="%" value={draft.pct} error={problems.pct} onChange={(pct) => edit({ pct })} />
  );
  const items = (label: string, line: "items" | "given") => (
    <OpenBox {...(line === "items" ? { help: "tour.deal.items" } : { help: "tour.deal.given" })} label={label} value={sideWords(line === "items" ? bought : given, menu, locale)} onPress={() => open(line)} />
  );
  const giftName = draft.scope === "items" && draft.productIds.length === 1 ? itemName(menu, draft.productIds[0]!, locale) : "";
  const buys = shape === "buy_same" || shape === "buy_other";
  // The minimum is a box where it is what the offer is about, and a closed line elsewhere until one is set. Once the box
  // is out it stays, so emptying it to type another amount does not take it away.
  const [minimumAsked, setMinimumAsked] = useState(() => Boolean(draft.min.trim()));
  const minimumInCard = shape === "money" || shape === "delivery" || shape === "gift" || minimumAsked;

  return (
    <>
      {bill && <ExampleBill bill={bill} />}
      {shape === "money" && (
        <div data-help="tour.deal.off" className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <NumberBox id="offer-off" label="" big value={draft.off} error={draft.off.trim() ? problems.off : undefined} suffix={draft.offBy === "pct" ? undefined : unit}
              empty={draft.offBy === "pct" ? say("Percent", "النسبة") : say("Amount", "المبلغ")} onChange={(off) => edit({ off })} />
          </div>
          <PercentOrAmount value={draft.offBy} unit={unit} label={say("Percent or amount", "نسبة أو مبلغ")} onChange={(offBy) => edit({ offBy })} />
        </div>
      )}
      {shape === "money" && <Minimum help="tour.deal.min" draft={draft} ctx={ctx} edit={edit} label={say("On orders from", "على الطلبات من")} error={problems.min} hint={say("Counted after free or cheaper items come off. Leave empty for every order.", "يُحسب بعد خصم المنتجات المجانية أو المخفَّضة. اتركه فارغًا ليشمل كل الطلبات.")} />}
      {shape === "delivery" && <Minimum help="tour.deal.min" draft={draft} ctx={ctx} edit={edit} big label={say("On orders from", "على الطلبات من")} error={problems.min} hint={say("Counted after all discounts. Clear the box to make every delivery free.", "يُحسب بعد كل الخصومات. امسح الخانة ليصبح التوصيل مجانيًا لكل الطلبات.")} />}
      {buys && (
        <div data-help="tour.deal.buys" className="grid grid-cols-2 gap-3">
          {box("buy", say("They buy", "يشتري"))}
          {box("get", draft.free ? say("They get free", "يحصل مجانًا على") : say("They get", "يحصل على"))}
        </div>
      )}
      {(shape === "items_off" || (buys && !draft.free) || (shape === "items" && !draft.free)) && percent(shape === "items_off")}
      {shape === "items" && box("get", say("How many they get (0 = every one)", "كم يحصلون عليه (0 = الكل)"))}
      {shape === "buy_other" ? (
        <>
          {items(draft.buy === "1" ? say("They buy one of", "يشتري واحدًا من") : say("They buy from", "يشتري من"), "items")}
          {items(draft.get === "1" ? (draft.free ? say("They get one free of", "يحصل مجانًا على واحد من") : say("They get one of", "يحصل على واحد من")) : say("They get from", "يحصل على من"), "given")}
        </>
      ) : shape === "gift" ? (
        <div className="grid gap-1">
          {items(say("They get free", "يحصل مجانًا على"), "items")}
          {giftName && <p className="text-xs text-muted-foreground">{say(`The guest adds ${giftName}, and it costs nothing.`, `يضيف العميل ${giftName} ولا يدفع ثمنه.`)}</p>}
        </div>
      ) : shape !== "money" && shape !== "delivery" && items(say("On which items", "على أي منتجات"), "items")}
      {shape === "gift" && box("get", say("How many", "العدد"))}
      {shape === "gift" && <Minimum help="tour.deal.min" draft={draft} ctx={ctx} edit={edit} label={say("On orders from", "على الطلبات من")} error={problems.min} />}
      {shape !== "money" && shape !== "delivery" && shape !== "gift" && minimumInCard
        && <Minimum draft={draft} ctx={ctx} edit={edit} label={say("On orders from", "على الطلبات من")} error={problems.min} hint={say("Leave empty for every order.", "اتركه فارغًا ليشمل كل الطلبات.")} />}
      {warning && <p role="status" className="rounded-xl bg-muted px-3 py-2 text-sm">{warning}</p>}
      <div className="mt-auto pt-2">
        {!minimumInCard && <ClosedLine label={say("On orders from", "على الطلبات من")} value={say("Every order", "كل الطلبات")} onPress={() => setMinimumAsked(true)} />}
        <CardClosedLines draft={draft} ctx={ctx} open={open} types={shape !== "delivery"} />
      </div>
    </>
  );
}

export function CardClosedLines({ draft, ctx, open, types }: { draft: DealDraft; ctx: CardContext; open: (line: CardLine) => void; types: boolean }) {
  const say = (en: string, ar: string) => pick(ctx.locale, en, ar);
  return (
    <>
      <ClosedLine help="tour.deal.when" label={say("When", "متى")} value={whenWords(draft, ctx.locale)} onPress={() => open("when")} />
      {types && <ClosedLine label={say("Order types", "أنواع الطلب")} value={modeWords(draft.modes, ctx.locale)} onPress={() => open("types")} />}
      <ClosedLine label={say("Name guests see", "الاسم الذي يراه العميل")} value={draft.name.trim() || autoName(draft, ctx.language, ctx.menu, ctx.nameUnit)} onPress={() => open("name")} />
    </>
  );
}
