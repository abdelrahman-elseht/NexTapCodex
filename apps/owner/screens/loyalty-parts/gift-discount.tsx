// Owns the "A discount" part of the gift picker: the five kinds of gift that are not one free item, the boxes each needs, whether it adds up
// with the page's offers, and the name customers will read. What the form means is gift-model.ts; its items screen is the
// checkout offers' own (checkout-offers/pickers.tsx). Excludes saving (use-program-save.ts).
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { sideWords } from "../live-editor/checkout-offers/offer-model";
import { ChoiceCard, NumberBox, OpenBox, PercentOrAmount } from "../live-editor/checkout-offers/parts";
import { ItemsScreen } from "../live-editor/checkout-offers/pickers";
import { SwitchRow } from "../live-editor/editors/controls";
import type { DealDraft, ItemSide } from "../live-editor/editors/order-deal-builder";
import { boughtSide, givenSide } from "../live-editor/editors/order-deal-builder";
import type { Menu } from "./free-item";
import { asksMost, dealNumberProblems, formOf, formOfKind, giftOf, offerMenu, type Gift, type GiftForm, type GiftKind, type GiftPick } from "./gift-model";

type Side = "bought" | "given" | "combo";

export function GiftDiscount({ locale, gift, menu: loaded, onPick }: { locale: "en" | "ar"; gift: Gift | null | undefined; menu: Menu; onPick: (pick: GiftPick) => void }) {
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const [form, setForm] = useState<GiftForm>(() => formOf(gift));
  const [open, setOpen] = useState<Side | null>(null);
  const [asked, setAsked] = useState(false);
  const menu = offerMenu(loaded), unit = loaded.currency, units = loaded.units ?? { en: unit, ar: unit };
  const { draft, kind } = form;
  const edit = (change: Partial<DealDraft>) => setForm((now) => ({ ...now, draft: { ...now.draft, ...change } }));
  const choose = (next: GiftKind) => { setAsked(false); if (next !== kind) setForm((now) => formOfKind(next, now)); };
  const problems = dealNumberProblems(draft, locale);
  const made = giftOf(form, menu, units, locale);
  const comboSide: ItemSide = { scope: "items", ids: form.ids, categoryIds: [] };

  if (open) {
    const side = open === "combo" ? comboSide : open === "given" ? givenSide(draft) : boughtSide(draft);
    const taken = open === "combo" || !draft.other ? undefined : open === "given" ? boughtSide(draft) : givenSide(draft);
    const done = (next: ItemSide) => {
      if (open === "combo") setForm((now) => ({ ...now, ids: next.ids }));
      else if (open === "given") edit({ freeScope: next.scope, freeIds: next.ids, freeCategoryIds: next.categoryIds });
      else edit({ scope: next.scope, productIds: next.ids, categoryIds: next.categoryIds });
      setOpen(null);
    };
    return <div className="fixed inset-0 z-50 bg-background"><ItemsScreen locale={locale} unit={unit} menu={menu} side={side} taken={taken} onDone={done} onBack={() => setOpen(null)} {...(open === "combo" ? { itemsOnly: 6 } : {})} /></div>;
  }

  const minimum = <NumberBox id="gift-min" label={tr("On orders from", "على الطلبات من")} suffix={unit} value={draft.min} empty={tr("Every order", "كل الطلبات")} error={problems.min} onChange={(min) => edit({ min })} />;
  const items = (label: string, side: Side) => <OpenBox label={label} value={sideWords(side === "combo" ? comboSide : side === "given" ? givenSide(draft) : boughtSide(draft), menu, locale)} onPress={() => setOpen(side)} />;
  const card = (id: GiftKind, title: string, line: string, body?: React.ReactNode) => <ChoiceCard key={id} on={kind === id} title={title} line={line} onPress={() => choose(id)}>{body}</ChoiceCard>;
  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); if (typeof made === "string") setAsked(true); else onPick(made); }}>
      <div role="radiogroup" aria-label={tr("Kind of gift", "نوع الهدية")} className="grid gap-2">
        {card("money", tr("Money off the order", "خصم على الطلب"), tr("10% off, or 50 off", "خصم 10%، أو خصم 50"), <>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1"><NumberBox id="gift-off" label={tr("How much off", "مقدار الخصم")} suffix={draft.offBy === "pct" ? "%" : unit} value={draft.off} error={draft.off.trim() ? problems.off : undefined} onChange={(off) => edit({ off })} /></div>
            <PercentOrAmount value={draft.offBy} unit={unit} label={tr("Percent or amount", "نسبة أو مبلغ")} onChange={(offBy) => edit({ offBy })} />
          </div>
          {minimum}
        </>)}
        {card("delivery", tr("Free delivery", "توصيل مجاني"), tr("The delivery fee comes off", "يُخصم سعر التوصيل"), minimum)}
        {card("buy", tr("Buy some, get some free", "اشترِ واحصل على مجاني"), tr("Buy a coffee, get a cookie free", "اشترِ قهوة واحصل على كوكيز مجانًا"), <>
          <div className="grid grid-cols-2 gap-3">
            <NumberBox id="gift-buy" label={tr("They buy", "يشتري")} value={draft.buy} error={problems.buy} onChange={(buy) => edit({ buy })} />
            <NumberBox id="gift-get" label={tr("They get free", "يحصل مجانًا على")} value={draft.get} error={problems.get} onChange={(get) => edit({ get })} />
          </div>
          {items(tr("They buy from", "يشتري من"), "bought")}
          <SwitchRow checked={draft.other} onCheckedChange={(other) => edit({ other })} label={tr("The free one is a different item", "المجاني صنف مختلف")} />
          {draft.other && items(tr("They get from", "يحصل على من"), "given")}
        </>)}
        {card("percent", tr("Percent off an item", "خصم نسبة على صنف"), tr("50% off one dessert", "خصم 50% على حلوى واحدة"), <>
          <div className="grid grid-cols-2 gap-3">
            <NumberBox id="gift-pct" label={tr("Percent off", "نسبة الخصم")} suffix="%" value={draft.pct} error={draft.pct.trim() ? problems.pct : undefined} onChange={(pct) => edit({ pct })} />
            <NumberBox id="gift-units" label={tr("How many", "العدد")} value={draft.get} error={problems.get} onChange={(get) => edit({ get })} />
          </div>
          {items(tr("On which items", "على أي منتجات"), "bought")}
        </>)}
        {card("combo", tr("Items together at one price", "أصناف معًا بسعر واحد"), tr("Coffee and cake for 100", "قهوة وكيك بسعر 100"), <>
          {items(tr("The items (2 to 6)", "الأصناف (من 2 إلى 6)"), "combo")}
          <NumberBox id="gift-price" label={tr("Price for all of them", "السعر لكل الأصناف")} suffix={unit} value={form.price} onChange={(price) => setForm((now) => ({ ...now, price }))} />
        </>)}
      </div>
      {kind && asksMost(form) && <NumberBox id="gift-max" label={tr("The most it takes off", "أقصى خصم")} suffix={unit} value={form.max} empty={tr("No limit", "بلا حد")} onChange={(max) => setForm((now) => ({ ...now, max }))} />}
      {kind && <SwitchRow checked={!form.alone} onCheckedChange={(both) => setForm((now) => ({ ...now, alone: !both }))} label={tr("Works together with your offers", "تعمل مع عروضك")} />}
      {typeof made !== "string" && <div className="grid gap-1">
        <p className="text-sm font-semibold">{tr("Customers read", "يقرأ العملاء")}</p>
        <p className="rounded-2xl bg-muted p-4 text-sm"><bdi>{locale === "ar" ? made.rewardAr : made.rewardEn}</bdi></p>
      </div>}
      {asked && typeof made === "string" && <p role="alert" className="text-sm text-destructive">{made}</p>}
      <Button type="submit" size="touch-lg" className="w-full text-base" disabled={!kind}>{tr("Use this", "استخدم هذا")}</Button>
    </form>
  );
}
