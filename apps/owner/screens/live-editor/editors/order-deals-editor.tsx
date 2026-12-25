// Owns the owner's checkout offers editor (profile-view `orderDeals`), shown under the order charges: a builder where any offer
// is a reward (free delivery, items free or a percent off, or a percent or amount off the whole order) plus conditions (minimum
// order, order types, week days, hours, first and last day), started from a ready-made shortcut or from scratch, with a plain
// sentence under each offer and a switch to turn it on or off. Every yes/no or pick-many choice is a checkbox (items, order
// types, days, free, other items, and "Count the total after other discounts" on an item offer with a minimum), and one checkbox under the list says whether whole-order discounts add up (ticked, the
// default) or only the biggest applies (`orderDealsBestOnly`). Excludes the draft model, shortcuts and sentence
// (order-deal-builder.ts), validation and the "on now" rule (Worker domain/order-deals.ts), the cart math (public site
// cart-order.js) and saving the profile (the screen commits the model). The model changes only while every offer is complete.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { Input } from "@/apps/shared/components/ui/input";
import { MAX_ORDER_DEALS, dealHasEnded, dealIsLive, type OrderDeal, type OrderDealKind, type OrderDealMode } from "@/workers/phase1-foundation/src/domain/order-deals";
import { pick } from "../copy";
import type { ProfileModel } from "../profile-model";
import { loadCatalog, type CatalogState } from "./catalog-api";
import { Field, Segmented, Switch } from "./controls";
import { currencyLabel, pageCurrency } from "./currency";
import { plainDigits, readWhole } from "@/apps/owner/number-text";
import { SHORTCUTS, SHORTCUT_LABELS, dayDraft, dealNumberProblems, dealOf, dealSentence, draftFromShortcut, savableDeals, draftOf, sharedItemOffers, type DealDraft, type Shortcut } from "./order-deal-builder";
import type { EditorProps } from "./types";

// Saturday first, as the week reads in Egypt; values are Date.getDay() numbers.
const DAYS: Array<[string, string, string]> = [["6", "Sat", "السبت"], ["0", "Sun", "الأحد"], ["1", "Mon", "الاثنين"], ["2", "Tue", "الثلاثاء"], ["3", "Wed", "الأربعاء"], ["4", "Thu", "الخميس"], ["5", "Fri", "الجمعة"]];
const MODES: Array<[OrderDealMode, string, string]> = [["dine_in", "On-site", "داخل المكان"], ["delivery", "Delivery", "توصيل"], ["pickup", "Pickup", "استلام"]];
const REWARDS: Array<[OrderDealKind, string, string]> = [["buy_get", "Items free or off", "منتجات مجانية أو بخصم"], ["order_off", "Off the whole order", "خصم على الطلب كله"], ["free_delivery", "Free delivery", "توصيل مجاني"]];

export function OrderDealsEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const unit = currencyLabel(pageCurrency(model), locale);
  const asked = ctx.offerStart?.kind === "day" ? ctx.offerStart : null;
  // Opened from Sales: one more offer, filled with the quiet day and hours. It is kept only once the owner types a percent.
  const [start] = useState(() => asked && ((model.orderDeals as OrderDeal[] | undefined)?.length ?? 0) < MAX_ORDER_DEALS
    ? dayDraft(asked, `d${Date.now().toString(36)}`) : null);
  const [drafts, setDrafts] = useState<DealDraft[]>(() => [...((model.orderDeals as OrderDeal[] | undefined) ?? []).map(draftOf), ...(start ? [start] : [])]);
  // or one there is already, to change or switch off
  const [change] = useState(() => ctx.offerStart?.kind === "deal" ? ctx.offerStart.id : null);
  const [open, setOpen] = useState<string | null>(start?.id ?? change);
  // The offers sit under the charges: bring the line about this one into view.
  useEffect(() => { if (asked || change) document.getElementById("order-deal-start")?.scrollIntoView({ block: "start" }); }, []);
  const [catalog, setCatalog] = useState<CatalogState | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadCatalog(ctx).then((value) => { if (!cancelled) setCatalog(value); }).catch(() => undefined);
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  const results = drafts.map((draft) => dealOf(draft, locale));
  function update(next: DealDraft[]) {
    setDrafts(next);
    const deals = savableDeals(next.map((draft) => dealOf(draft, locale)));
    if (!deals) return;
    onChange({ ...model, orderDeals: deals.length ? deals : undefined } as ProfileModel);
  }
  const edit = (id: string, change: Partial<DealDraft>) => update(drafts.map((draft) => (draft.id === id ? { ...draft, ...change } : draft)));

  function add(shortcut: Shortcut) {
    const id = `d${Date.now().toString(36)}`;
    update([...drafts, draftFromShortcut(shortcut, id)]);
    setOpen(id);
  }

  const itemName = (id: string) => {
    const product = catalog?.products.find((entry) => entry.id === id);
    return product ? product.title[locale] || product.title.en || product.title.ar : say("Removed item", "منتج محذوف");
  };

  function state(draft: DealDraft, result: OrderDeal | string): string {
    if (typeof result === "string") return `${result} ${say("Not saved until it's finished.", "لن يُحفظ حتى يكتمل.")}`;
    const now = new Date();
    return !draft.on ? say("Off", "متوقف") : dealHasEnded(result, now) ? say("Ended", "انتهى")
      : dealIsLive(result, now) ? say("On now", "يعمل الآن") : say("Not on right now", "لا يعمل الآن");
  }

  /** One checkbox per option, two or three to a row; a plain function so focus stays on the box that was ticked. */
  function checks<T extends string>(label: string, options: Array<{ value: T; label: string }>, selected: T[], onSet: (next: T[]) => void) {
    return (
      <fieldset className="grid gap-1">
        <legend className="text-sm font-medium">{label}</legend>
        <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
          {options.map((option) => (
            <label key={option.value} className="flex min-h-11 items-center gap-2 text-sm">
              <Checkbox checked={selected.includes(option.value)}
                onCheckedChange={(next) => onSet(next ? [...selected, option.value] : selected.filter((value) => value !== option.value))} />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  function check(label: string, checked: boolean, onSet: (next: boolean) => void) {
    return (
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Checkbox checked={checked} onCheckedChange={(next) => onSet(Boolean(next))} />{label}
      </label>
    );
  }

  /** Item checkboxes with one quick button per category that ticks all its items. */
  // A plain function (not a component), so the chips keep their focus when a toggle re-renders the editor.
  function itemPicker(id: string, label: string, selected: string[], onSet: (ids: string[]) => void) {
    if (!catalog) return <p role="status" className="text-sm text-muted-foreground">{say("Loading items", "جار تحميل المنتجات")}</p>;
    const ids = [...catalog.products.map((product) => product.id), ...selected.filter((pid) => !catalog.products.some((product) => product.id === pid))];
    return (
      <div className="grid gap-2" id={id}>
        {catalog.categories.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {catalog.categories.map((category) => {
              const members = catalog.products.filter((product) => product.categoryIds?.includes(category.id)).map((product) => product.id);
              if (!members.length) return null;
              return (
                <Button key={category.id} type="button" variant="outline" size="sm" className="min-h-11"
                  onClick={() => onSet([...new Set([...selected, ...members])])}>
                  {say(`+ All of ${category.title.en || category.title.ar}`, `+ كل ${category.title.ar || category.title.en}`)}
                </Button>
              );
            })}
          </div>
        )}
        {checks(label, ids.map((pid) => ({ value: pid, label: itemName(pid) })), selected, onSet)}
      </div>
    );
  }

  // Two item offers on the same items: the later one's card says which goes first (job 7: offers dropped silently).
  const shared = sharedItemOffers(drafts);
  function overlapText(first: DealDraft, itemIds: string[]): string {
    const names = itemIds.slice(0, 2).map(itemName).join(say(" and ", " و")) + (itemIds.length > 2 ? say(` (+${itemIds.length - 2} more)`, ` (+${itemIds.length - 2} أخرى)`) : "");
    const other = first.name.trim() || dealSentence(first, locale, itemName, unit);
    return say(`${names} ${itemIds.length > 1 ? "are" : "is"} also in “${other}”, which the cart applies first. When both are on together, this offer only gets what that one leaves.`,
      `${names} ضمن عرض «${other}» أيضًا، والسلة تطبّقه أولًا. عندما يعمل العرضان معًا، يحصل هذا العرض على ما يتبقى فقط.`);
  }
  return (
    <section className="grid gap-3 border-t pt-4" aria-labelledby="order-deals-title">
      <div className="grid gap-1">
        <h3 id="order-deals-title" className="text-base font-semibold">{say("Offers at checkout", "عروض الطلب")}</h3>
        <p className="text-sm text-muted-foreground">{say("Build any offer from what guests get and when it applies. Guests see it in the cart, and it applies by itself when the order fits.", "اصنع أي عرض مما يحصل عليه العميل ومتى يعمل. يظهر في السلة ويُطبَّق تلقائيًا عندما يناسبه الطلب.")}</p>
      </div>
      {(asked || change) && (
        <p id="order-deal-start" role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
          {change ? (drafts.some((draft) => draft.id === change)
            ? say("The offer from your sales is open below. Change it or switch it off, press Done, then publish your page.", "العرض الذي ظهر في مبيعاتك مفتوح بالأسفل. عدّله أو أوقفه، ثم اضغط «تم»، ثم انشر صفحتك.")
            : say("That offer is no longer here.", "هذا العرض لم يعد موجودًا."))
            : start ? say("Filled in from your sales: the quiet day and hours. Type the percent off, press Done, then publish your page.", "ملأنا العرض من مبيعاتك باليوم والساعات الهادئة. اكتب نسبة الخصم، ثم اضغط «تم»، ثم انشر صفحتك.")
            : say(`You already have ${MAX_ORDER_DEALS} offers here. Delete one to add another.`, `لديك ${MAX_ORDER_DEALS} عرضًا هنا بالفعل. احذف عرضًا لتضيف غيره.`)}
        </p>
      )}
      {drafts.map((draft, index) => {
        const result = results[index]!;
        const id = `deal-${draft.id}`;
        const sentence = dealSentence(draft, locale, itemName, unit);
        const overlap = shared.get(draft.id);
        const problems = dealNumberProblems(draft, locale);
        const buysNothing = readWhole(draft.buy) === 0;
        // A closed card with a bad number: Done opens it and goes to the box (editor-footer.tsx).
        const hidden = open !== draft.id && Object.keys(problems).length > 0;
        return (
          <article key={draft.id} className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <button type="button" className="grid min-h-11 flex-1 text-start" aria-expanded={open === draft.id} {...(hidden ? { "data-invalid": "closed" } : {})} onClick={() => setOpen(open === draft.id ? null : draft.id)}>
                <span className="text-sm font-medium">{draft.name.trim() || sentence}</span>
                {draft.name.trim() && <span className="text-sm text-muted-foreground">{sentence}</span>}
                <span className={typeof result === "string" ? "text-sm text-destructive" : "text-xs text-muted-foreground"}>{state(draft, result)}</span>
                {overlap && <span className="text-xs text-amber-700 dark:text-amber-400">{overlapText(overlap.first, overlap.itemIds)}</span>}
              </button>
              <Switch checked={draft.on} onCheckedChange={(on) => edit(draft.id, { on })} label={say("Offer on", "العرض يعمل")} />
            </div>
            {open === draft.id && (
              <div className="grid gap-4">
                <Field id={`${id}-name`} label={say("Name guests see (optional)", "الاسم الذي يراه العميل (اختياري)")} counter={{ value: draft.name, max: 40 }}>
                  <Input id={`${id}-name`} value={draft.name} maxLength={40} onChange={(event) => edit(draft.id, { name: event.target.value })} className="min-h-11" />
                </Field>
                <div className="grid gap-2">
                  <p className="text-sm font-medium">{say("What guests get", "ما يحصل عليه العميل")}</p>
                  <Segmented label={say("What guests get", "ما يحصل عليه العميل")} value={draft.kind}
                    options={REWARDS.map(([value, en, ar]) => ({ value, label: say(en, ar) }))}
                    onChange={(kind) => edit(draft.id, { kind, ...(kind === "order_off" && !draft.off ? { off: "10" } : {}) })} />
                </div>
                {draft.kind === "buy_get" && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id={`${id}-buy`} label={say("They buy", "يشتري")} hint={say("0 = nothing needed", "0 = بدون شرط شراء")} {...(problems.buy ? { error: problems.buy } : {})}>
                        <Input id={`${id}-buy`} inputMode="numeric" value={draft.buy} aria-invalid={Boolean(problems.buy)} onChange={(event) => edit(draft.id, { buy: plainDigits(event.target.value) })} className="min-h-11" />
                      </Field>
                      <Field id={`${id}-get`} label={say("They get", "يحصل على")} {...(buysNothing ? { hint: say("0 = every one", "0 = الكل") } : {})} {...(problems.get ? { error: problems.get } : {})}>
                        <Input id={`${id}-get`} inputMode="numeric" value={draft.get} aria-invalid={Boolean(problems.get)} onChange={(event) => edit(draft.id, { get: plainDigits(event.target.value) })} className="min-h-11" />
                      </Field>
                    </div>
                    {itemPicker(`${id}-items`, buysNothing ? say("Items with the offer", "المنتجات في العرض") : say("Items they buy (any mix counts)", "المنتجات التي يشتريها (أي مزيج)"),
                      draft.productIds, (productIds) => edit(draft.id, { productIds }))}
                    {!buysNothing && check(say("They get other items (not more of the same)", "يحصل على منتجات أخرى (ليست من نفس المنتجات)"), draft.other, (other) => edit(draft.id, { other }))}
                    {!buysNothing && draft.other && (
                      itemPicker(`${id}-free`, say("Items they get", "المنتجات التي يحصل عليها"), draft.freeIds, (freeIds) => edit(draft.id, { freeIds }))
                    )}
                    <div className="grid grid-cols-2 items-end gap-3">
                      {check(say("Free (untick for a percent off)", "مجانًا (أزل العلامة لخصم بنسبة)"), draft.free,
                        (free) => edit(draft.id, { free, ...(!free && !draft.pct ? { pct: "50" } : {}) }))}
                      {!draft.free && (
                        <Field id={`${id}-pct`} label={say("Percent off", "نسبة الخصم")} {...(problems.pct ? { error: problems.pct } : {})}>
                          <Input id={`${id}-pct`} inputMode="numeric" value={draft.pct} aria-invalid={Boolean(problems.pct)} onChange={(event) => edit(draft.id, { pct: plainDigits(event.target.value) })} className="min-h-11" />
                        </Field>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{say("The cheapest units get the offer.", "الأرخص يحصل على العرض.")}</p>
                  </>
                )}
                {draft.kind === "order_off" && (
                  <div className="grid grid-cols-2 items-end gap-3">
                    <Segmented label={say("Percent or amount", "نسبة أو مبلغ")} value={draft.offBy}
                      options={[{ value: "pct", label: "%" }, { value: "amount", label: unit }]} onChange={(offBy) => edit(draft.id, { offBy })} />
                    <Field id={`${id}-off`} label={draft.offBy === "pct" ? say("Percent off", "نسبة الخصم") : say(`Amount off (${unit})`, `مبلغ الخصم (${unit})`)} {...(problems.off ? { error: problems.off } : {})}>
                      <Input id={`${id}-off`} inputMode="decimal" value={draft.off} aria-invalid={Boolean(problems.off)} onChange={(event) => edit(draft.id, { off: plainDigits(event.target.value) })} className="min-h-11" />
                    </Field>
                  </div>
                )}
                <p className="text-sm font-medium">{say("When it applies", "متى يعمل")}</p>
                <Field id={`${id}-min`} label={say(`Minimum order (${unit}, optional)`, `الحد الأدنى للطلب (${unit}، اختياري)`)} {...(problems.min ? { error: problems.min } : {})}>
                  <Input id={`${id}-min`} inputMode="decimal" value={draft.min} aria-invalid={Boolean(problems.min)} onChange={(event) => edit(draft.id, { min: plainDigits(event.target.value) })} className="min-h-11" />
                </Field>
                {draft.kind === "buy_get" && draft.min.trim() !== "" && (
                  <div className="grid gap-1">
                    {check(say("Count the total after other discounts", "احسب الإجمالي بعد الخصومات الأخرى"), draft.minAfter, (minAfter) => edit(draft.id, { minAfter }))}
                    <p className="text-xs text-muted-foreground">{say("Unticked, the minimum counts the order before other item offers.", "بدون علامة، يُحسب الحد الأدنى على الطلب قبل عروض المنتجات الأخرى.")}</p>
                  </div>
                )}
                {checks(say("Order types (none ticked means all)", "أنواع الطلب (بدون علامة يعني الكل)"), MODES.map(([value, en, ar]) => ({ value, label: say(en, ar) })),
                  draft.modes, (modes) => edit(draft.id, { modes }))}
                {checks(say("Days (none ticked means every day)", "الأيام (بدون علامة يعني كل يوم)"), DAYS.map(([value, en, ar]) => ({ value, label: say(en, ar) })),
                  draft.days, (days) => edit(draft.id, { days }))}
                <div className="grid grid-cols-2 gap-3">
                  <Field id={`${id}-hfrom`} label={say("From time (optional)", "من الساعة (اختياري)")}><Input id={`${id}-hfrom`} type="time" value={draft.hourFrom} onChange={(event) => edit(draft.id, { hourFrom: event.target.value })} className="min-h-11" /></Field>
                  <Field id={`${id}-hto`} label={say("To time (optional)", "إلى الساعة (اختياري)")}><Input id={`${id}-hto`} type="time" value={draft.hourTo} onChange={(event) => edit(draft.id, { hourTo: event.target.value })} className="min-h-11" /></Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field id={`${id}-from`} label={say("First day (optional)", "أول يوم (اختياري)")}><Input id={`${id}-from`} type="date" value={draft.from} onChange={(event) => edit(draft.id, { from: event.target.value })} className="min-h-11" /></Field>
                  <Field id={`${id}-to`} label={say("Last day (optional)", "آخر يوم (اختياري)")}><Input id={`${id}-to`} type="date" value={draft.to} onChange={(event) => edit(draft.id, { to: event.target.value })} className="min-h-11" /></Field>
                </div>
                <Button type="button" variant="outline" className="min-h-11 text-destructive" onClick={() => { update(drafts.filter((entry) => entry.id !== draft.id)); setOpen(null); }}>
                  {say("Delete offer", "حذف العرض")}
                </Button>
              </div>
            )}
          </article>
        );
      })}
      {drafts.length > 0 && (
        <div className="grid gap-1">
          {check(say("Whole-order discounts add up", "خصومات الطلب كله تُجمع معًا"), !model.orderDealsBestOnly,
            (stack) => onChange({ ...model, orderDealsBestOnly: stack ? undefined : true } as ProfileModel))}
          <p className="text-xs text-muted-foreground">{say("Untick to give only the biggest one when an order fits two. Item offers and free delivery still apply on top.", "أزل العلامة ليحصل الطلب على أكبر خصم فقط عندما يناسب خصمين. عروض المنتجات والتوصيل المجاني تُطبَّق فوقه دائمًا.")}</p>
        </div>
      )}
      {drafts.length < MAX_ORDER_DEALS && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">{say("Add an offer: pick a ready-made one, then change anything", "أضف عرضًا: اختر عرضًا جاهزًا ثم غيّر ما تريد")}</p>
          <Segmented label={say("Add an offer", "أضف عرضًا")} value={"" as Shortcut}
            options={SHORTCUTS.map((shortcut) => ({ value: shortcut, label: `+ ${say(...SHORTCUT_LABELS[shortcut])}` }))} onChange={add} />
          <p className="text-xs text-muted-foreground">{say("Combos with one price and item discounts with their own photo are made under Offers.", "الكومبو بسعر واحد وخصومات المنتجات بصورتها تُصنع من قسم العروض.")}</p>
        </div>
      )}
    </section>
  );
}
