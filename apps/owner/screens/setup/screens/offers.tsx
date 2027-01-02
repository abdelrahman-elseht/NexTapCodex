// The "offers" screen of the new setup (piece N of docs/specs/ui-refactor/ONBOARDING.md): "Give guests an offer?". A few
// offers proposed from the saved menu, each with a money example, ticked, changed with the pencil, or made from scratch,
// and the guest's bill when an order gets them. The main button puts the ticked ones on the page as checkout offers, which
// the Offers screen changes later. No reader and no request beside the menu's own. What is ticked, changed or half typed
// stays in this browser. Excludes the rules (offers-model.ts), the windows (offers-sheets.tsx), the guest's bill
// (checkout-picture.tsx) and the menu's saving (use-menu.ts).
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { arCount } from "@/apps/shared/plural";
import { cn } from "@/apps/shared/utils";
import { stableJson } from "@/apps/owner/autosave";
import type { OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";
import { currencyLabel, pageCurrency } from "../../live-editor/editors/currency";
import type { DealDraft } from "../../live-editor/editors/order-deal-builder";
import { Mark } from "../../live-editor/checkout-offers/parts";
import { useSetup, useStepFrame } from "../step";
import { billOf, exampleLine } from "./offers-bill";
import { Bill, OfferSheet } from "./offers-sheets";
import {
  answersOf, canStack, deliveryOf, newOwn, offerIdeas, offerItems, offerMenu, offerTitle, OWN_PREFIX,
  PREFIX, readOffersMemory, roomFor, sectionsOf, toDeal, withOffers, writeOffersMemory, type OffersMemory, type Sheet,
} from "./offers-model";
import { UndoLine, type Undo } from "./people-parts";
import { useMenu } from "./use-menu";

export default function Screen() {
  const { locale, businessId, pageId, model, update, save: saveNow, skip, go } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const menuState = useMenu();
  const catalog = menuState.menu;
  const [memory, setMemory] = useState(() => readOffersMemory(businessId, pageId));
  const [undo, setUndo] = useState<Undo | null>(null);

  function remember(next: OffersMemory) {
    setMemory(next);
    writeOffersMemory(businessId, pageId, next);
  }

  const pageLang = model.language === "ar" ? "ar" : "en";
  const unit = currencyLabel(pageCurrency(model), locale);
  const nameUnit = currencyLabel(pageCurrency(model), pageLang);
  const delivery = deliveryOf(model);
  const menu = catalog ? offerMenu(catalog) : null;
  const sections = catalog ? sectionsOf(catalog) : null;
  const words = menu && sections ? { menu, sections, unit } : null;
  const otherUnit = currencyLabel(pageCurrency(model), pageLang === "ar" ? "en" : "ar");
  const saved = menu && sections ? { menu, sections, unit: nameUnit, otherUnit } : null;
  const items = catalog && menu && saved ? offerItems(offerIdeas(catalog, menu, delivery), model, memory, saved) : [];
  const room = roomFor(model);
  const ticked = items.filter((item) => item.ticked).slice(0, Math.max(0, room));
  const deals = saved ? ticked.map((item) => toDeal(item.draft, saved, pageLang, locale)).filter((deal): deal is OrderDeal => typeof deal !== "string") : [];
  const stacks = canStack(deals);
  const best = stacks && (memory.best ?? Boolean(model.orderDealsBestOnly));
  const bill = menu && deals.length ? billOf(deals, best, model, menu, locale, unit) : null;
  const pageDeals = (model.orderDeals ?? []) as OrderDeal[];
  const onPage = pageDeals.filter((deal) => deal.id.startsWith(PREFIX));
  const asAdded = stableJson(withOffers(model, deals, stacks ? best : null)) === stableJson(model);

  const count = ticked.length;
  const primary = asAdded ? t("Continue", "متابعة")
    : onPage.length ? t("Save your changes", "احفظ التغييرات")
      : count === 1 ? t("Add this offer", "أضف العرض")
        : t(`Add the ${count} ticked offers`, `أضف ${arCount(count, ["العرض", "العرضين", "العروض", "عرضًا"])}`);

  useStepFrame({
    primary,
    disabled: !menu,
    hint: menuState.problem,
    onPrimary: () => {
      if (!menu) return false;
      update((current) => withOffers(current, deals, stacks ? best : null));
      // the page holds them now, so a later change made under Offers is what shows here
      const edits = { ...memory.edits };
      for (const deal of deals) delete edits[deal.id];
      remember({ ...memory, edits, open: null, ticked: Object.fromEntries(items.map((item) => [item.id, item.ticked])) });
      return true;
    },
    skip: t("No offers for now", "بدون عروض الآن"),
    onSkip: () => {
      if (onPage.length) update((current) => withOffers(current, [], null));
      remember({ ...memory, open: null, ticked: Object.fromEntries(items.map((item) => [item.id, false])) });
      skip();
    },
  });

  const tick = (id: string, on: boolean) => remember({ ...memory, ticked: { ...memory.ticked, [id]: on } });
  const change = (id: string, draft: DealDraft) => remember({ ...memory, open: { id, draft, isNew: false, answers: answersOf(draft) } });

  function save(open: Sheet, draft: DealDraft) {
    const own = open.id.startsWith(OWN_PREFIX);
    remember({
      ...memory, open: null, ticked: { ...memory.ticked, [open.id]: true },
      ...(own ? { own: [...memory.own.filter((one) => one.id !== open.id), draft] } : {}),
      // an offer already on the page is changed here and written by the main button
      edits: { ...memory.edits, [open.id]: draft },
    });
  }
  function remove(id: string) {
    const at = pageDeals.findIndex((deal) => deal.id === id), deal = pageDeals[at];
    const own = memory.own.find((one) => one.id === id), tickedBefore = memory.ticked[id], edit = memory.edits[id];
    const item = items.find((one) => one.id === id);
    const rest = { ...memory.ticked }, edits = { ...memory.edits };
    delete rest[id];
    delete edits[id];
    if (deal) update((current) => ({ ...current, orderDeals: (current.orderDeals as OrderDeal[] | undefined)?.filter((one) => one.id !== id) }) as typeof current);
    remember({ ...memory, open: null, ticked: rest, edits, own: memory.own.filter((one) => one.id !== id) });
    setUndo({
      words: t("Offer removed.", "حذفنا العرض."),
      run: () => {
        setUndo(null);
        if (deal) update((current) => {
          const list = [...((current.orderDeals ?? []) as OrderDeal[])];
          list.splice(at, 0, deal);
          return { ...current, orderDeals: list } as typeof current;
        });
        // the removal may be saved already, and the next save can be a part away or never come: write the offer back now.
        // Where the page still holds what was last saved, nothing is sent.
        if (deal) void saveNow();
        // from what is kept now, not from before the removal: other offers may have changed since
        setMemory((now) => {
          const next: OffersMemory = {
            ...now, own: own ? [...now.own, own] : item && !deal ? [...now.own, item.draft] : now.own,
            ticked: tickedBefore === undefined ? now.ticked : { ...now.ticked, [id]: tickedBefore },
            edits: edit ? { ...now.edits, [id]: edit } : now.edits,
          };
          writeOffersMemory(businessId, pageId, next);
          return next;
        });
      },
    });
  }

  const open = memory.open;
  /** Every other offer a guest could get: the list's and those made under Offers. */
  const otherDeals = (id: string): OrderDeal[] => [
    ...(saved ? items.filter((item) => item.id !== id).map((item) => toDeal(item.draft, saved, pageLang, locale)).filter((deal): deal is OrderDeal => typeof deal !== "string") : []),
    ...pageDeals.filter((deal) => !deal.id.startsWith(PREFIX)),
  ];

  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t("Give guests an offer?", "تقدّم عرضًا لعملائك؟")}</h1>
        <p className="text-sm text-muted-foreground">{t("It shows on your menu and comes off the bill by itself.", "يظهر في قائمتك ويُخصم من الحساب تلقائيًا.")}</p>
      </div>

      {!menu && (menuState.problem
        ? <Button type="button" variant="secondary" size="touch" onClick={menuState.retry}>{t("Try again", "حاول مرة أخرى")}</Button>
        : <LoadingState />)}

      {words && (
        <section className="grid gap-2">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <h2 className="font-semibold">{t("Ideas from your menu", "أفكار من قائمتك")}</h2>
            <span className="shrink-0 text-muted-foreground">{t("Tick any", "اختر ما تريد")}</span>
          </div>
          <ul className="grid gap-2">
            {items.map((item) => {
              const name = item.draft.name.trim() || offerTitle(item.draft, words, locale);
              const full = !item.ticked && count >= room;
              return (
                <li key={item.id} data-offer={item.id} className={cn("flex items-center gap-1 rounded-2xl border-2 ps-3 pe-1", item.ticked && "border-foreground")}>
                  <button type="button" role="checkbox" data-help="tour.setup.offers.tick" aria-checked={item.ticked} disabled={full} onClick={() => tick(item.id, !item.ticked)}
                    className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-lg py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-45">
                    <Mark on={item.ticked} />
                    <span className="grid min-w-0">
                      <span className="font-semibold break-words"><bdi>{name}</bdi></span>
                      <span className="text-sm break-words text-muted-foreground"><bdi>{exampleLine(item.draft, words, delivery, locale)}</bdi></span>
                    </span>
                  </button>
                  <Button type="button" variant="ghost" size="touch-icon" data-help="tour.setup.offers.edit" aria-label={t(`Change ${name}`, `تغيير ${name}`)} onClick={() => change(item.id, item.draft)}><Pencil aria-hidden="true" /></Button>
                </li>
              );
            })}
          </ul>
          <UndoLine undo={undo} label={t("Undo", "تراجع")} />
          {count >= room && <p className="text-sm text-muted-foreground">{t("Your page has all the offers it can hold.", "وصلت صفحتك إلى أقصى عدد من العروض.")}</p>}
          <Button type="button" variant="outline" size="touch" data-help="tour.setup.offers.own" disabled={count >= room} onClick={() => menu && remember({ ...memory, open: newOwn(menu, items.map((item) => item.id), Date.now()) })}>
            <Plus aria-hidden="true" />{t("Make your own offer", "أنشئ عرضك الخاص")}
          </Button>
        </section>
      )}

      {bill && (
        <section className="grid gap-2" data-offers-bill>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <h2 className="font-semibold">{deals.length === 1 ? t("With this offer", "مع هذا العرض") : deals.length === 2 ? t("If an order gets both", "إذا استحق الطلب العرضين") : t("If an order gets them all", "إذا استحق الطلب العروض كلها")}</h2>
            <span className="shrink-0 text-muted-foreground">{t("Guest's bill", "حساب العميل")}</span>
          </div>
          {stacks && (
            <div role="radiogroup" data-help="tour.setup.offers.both" aria-label={t("If an order gets both", "إذا استحق الطلب العرضين")} className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
              {([[false, t("Give both", "يأخذ الاثنين")], [true, t("Only the bigger one", "الأكبر فقط")]] as const).map(([only, label]) => (
                <button key={label} type="button" role="radio" aria-checked={best === only} onClick={() => remember({ ...memory, best: only })}
                  className={cn("min-h-11 rounded-lg px-2 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", best === only && "bg-background shadow-sm")}>{label}</button>
              ))}
            </div>
          )}
          {!stacks && deals.length > 1 && <p className="text-sm text-muted-foreground">{deals.length === 2 ? t("The guest gets both.", "يحصل العميل على العرضين.") : t("The guest gets them all.", "يحصل العميل على العروض كلها.")}</p>}
          {stacks && !best && bill.together && (
            <p className="text-sm text-muted-foreground" data-offers-together>{t(`Each comes off what is left: ${bill.together} off together.`, `كل خصم يُحسب من المتبقي، والمجموع ${bill.together}.`)}</p>
          )}
          <div data-help="tour.setup.offers.bill"><Bill summary={bill} locale={locale} /></div>
        </section>
      )}

      {menu && !catalog!.products.length && (
        <Button type="button" variant="ghost" size="touch" onClick={() => go("sections")}>{t("Add your menu", "أضف قائمتك")}</Button>
      )}

      {open && menu && sections && (
        <OfferSheet key={open.id} sheet={open} others={otherDeals(open.id)} locale={locale} pageLang={pageLang} model={model} menu={menu} sections={sections} unit={unit} nameUnit={nameUnit} delivery={delivery}
          onChange={(next) => remember({ ...memory, open: next })}
          onSave={(draft) => save(open, draft)}
          onRemove={open.id.startsWith(OWN_PREFIX) && !open.isNew ? () => remove(open.id) : undefined}
          onClose={() => remember({ ...memory, open: null })} />
      )}
    </div>
  );
}
