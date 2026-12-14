// Owns the owner's checkout offers editor (profile-view `orderDeals`), shown under the order charges: a builder where any offer
// is a reward (free delivery, items free or a percent off, or a percent or amount off the whole order) plus conditions (minimum
// order, order types, week days, hours, first and last day), started from a ready-made shortcut or from scratch, with a plain
// sentence under each offer and a switch to turn it on or off. Excludes the draft model, shortcuts and sentence
// (order-deal-builder.ts), validation and the "on now" rule (Worker domain/order-deals.ts), the cart math (public site
// cart-order.js) and saving the profile (the screen commits the model). The model changes only while every offer is complete.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { MAX_ORDER_DEALS, dealHasEnded, dealIsLive, validateOrderDeals, type OrderDeal, type OrderDealKind, type OrderDealMode } from "@/workers/phase1-foundation/src/domain/order-deals";
import { pick } from "../copy";
import type { ProfileModel } from "../profile-model";
import { loadCatalog, type CatalogState } from "./catalog-api";
import { Chips, Field, Segmented, Switch } from "./controls";
import { currencyLabel, pageCurrency } from "./currency";
import { SHORTCUTS, SHORTCUT_LABELS, dealOf, dealSentence, draftFromShortcut, draftOf, type DealDraft, type Shortcut } from "./order-deal-builder";
import type { EditorProps } from "./types";

// Saturday first, as the week reads in Egypt; values are Date.getDay() numbers.
const DAYS: Array<[string, string, string]> = [["6", "Sat", "السبت"], ["0", "Sun", "الأحد"], ["1", "Mon", "الاثنين"], ["2", "Tue", "الثلاثاء"], ["3", "Wed", "الأربعاء"], ["4", "Thu", "الخميس"], ["5", "Fri", "الجمعة"]];
const MODES: Array<[OrderDealMode, string, string]> = [["dine_in", "On-site", "داخل المكان"], ["delivery", "Delivery", "توصيل"], ["pickup", "Pickup", "استلام"]];
const REWARDS: Array<[OrderDealKind, string, string]> = [["buy_get", "Items free or off", "منتجات مجانية أو بخصم"], ["order_off", "Off the whole order", "خصم على الطلب كله"], ["free_delivery", "Free delivery", "توصيل مجاني"]];

export function OrderDealsEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const say = (en: string, ar: string) => pick(locale, en, ar);
  const unit = currencyLabel(pageCurrency(model), locale);
  const [drafts, setDrafts] = useState<DealDraft[]>(() => ((model.orderDeals as OrderDeal[] | undefined) ?? []).map(draftOf));
  const [open, setOpen] = useState<string | null>(null);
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
    const deals = next.map((draft) => dealOf(draft, locale));
    if (deals.some((deal) => typeof deal === "string")) return;
    try { validateOrderDeals(deals); } catch { return; }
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
    if (typeof result === "string") return result;
    const now = new Date();
    return !draft.on ? say("Off", "متوقف") : dealHasEnded(result, now) ? say("Ended", "انتهى")
      : dealIsLive(result, now) ? say("On now", "يعمل الآن") : say("Not on right now", "لا يعمل الآن");
  }

  /** Item chips with one quick button per category that adds all its items. */
  // A plain function (not a component), so the chips keep their focus when a toggle re-renders the editor.
  function itemPicker(id: string, label: string, selected: string[], onSet: (ids: string[]) => void) {
    if (!catalog) return <p role="status" className="text-sm text-muted-foreground">{say("Loading items", "جار تحميل المنتجات")}</p>;
    const ids = [...catalog.products.map((product) => product.id), ...selected.filter((pid) => !catalog.products.some((product) => product.id === pid))];
    return (
      <div className="grid gap-2" id={id}>
        <p className="text-sm font-medium">{label}</p>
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
        <Chips label={label} selected={selected} options={ids.map((pid) => ({ value: pid, label: itemName(pid) }))}
          onToggle={(pid, next) => onSet(next ? [...selected, pid] : selected.filter((entry) => entry !== pid))} />
      </div>
    );
  }

  const digit = (value: string) => value.replace(/\D/g, "").slice(0, 1);
  return (
    <section className="grid gap-3 border-t pt-4" aria-labelledby="order-deals-title">
      <div className="grid gap-1">
        <h3 id="order-deals-title" className="text-base font-semibold">{say("Offers at checkout", "عروض الطلب")}</h3>
        <p className="text-sm text-muted-foreground">{say("Build any offer from what guests get and when it applies. Guests see it in the cart, and it applies by itself when the order fits.", "اصنع أي عرض مما يحصل عليه العميل ومتى يعمل. يظهر في السلة ويُطبَّق تلقائيًا عندما يناسبه الطلب.")}</p>
      </div>
      {drafts.map((draft, index) => {
        const result = results[index]!;
        const id = `deal-${draft.id}`;
        const sentence = dealSentence(draft, locale, itemName, unit);
        return (
          <article key={draft.id} className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <button type="button" className="grid min-h-11 flex-1 text-start" aria-expanded={open === draft.id} onClick={() => setOpen(open === draft.id ? null : draft.id)}>
                <span className="text-sm font-medium">{draft.name.trim() || sentence}</span>
                {draft.name.trim() && <span className="text-sm text-muted-foreground">{sentence}</span>}
                <span className={typeof result === "string" ? "text-sm text-destructive" : "text-xs text-muted-foreground"}>{state(draft, result)}</span>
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
                      <Field id={`${id}-buy`} label={say("They buy", "يشتري")} hint={say("0 = nothing needed", "0 = بدون شرط شراء")}>
                        <Input id={`${id}-buy`} inputMode="numeric" value={draft.buy} onChange={(event) => edit(draft.id, { buy: digit(event.target.value) })} className="min-h-11" />
                      </Field>
                      <Field id={`${id}-get`} label={say("They get", "يحصل على")} {...(draft.buy === "0" ? { hint: say("0 = every one", "0 = الكل") } : {})}>
                        <Input id={`${id}-get`} inputMode="numeric" value={draft.get} onChange={(event) => edit(draft.id, { get: digit(event.target.value) })} className="min-h-11" />
                      </Field>
                    </div>
                    {itemPicker(`${id}-items`, draft.buy === "0" ? say("Items with the offer", "المنتجات في العرض") : say("Items they buy (any mix counts)", "المنتجات التي يشتريها (أي مزيج)"),
                      draft.productIds, (productIds) => edit(draft.id, { productIds }))}
                    {draft.buy !== "0" && (
                      <Segmented label={say("Which items they get", "ما المنتجات التي يحصل عليها")} value={draft.other ? "other" : "same"}
                        options={[{ value: "same", label: say("More of the same", "من نفس المنتجات") }, { value: "other", label: say("Other items", "منتجات أخرى") }]}
                        onChange={(value) => edit(draft.id, { other: value === "other" })} />
                    )}
                    {draft.buy !== "0" && draft.other && (
                      itemPicker(`${id}-free`, say("Items they get", "المنتجات التي يحصل عليها"), draft.freeIds, (freeIds) => edit(draft.id, { freeIds }))
                    )}
                    <div className="grid grid-cols-2 items-end gap-3">
                      <Segmented label={say("Free or a percent off", "مجانًا أو بخصم")} value={draft.free ? "free" : "pct"}
                        options={[{ value: "free", label: say("Free", "مجانًا") }, { value: "pct", label: say("% off", "خصم %") }]}
                        onChange={(value) => edit(draft.id, { free: value === "free", ...(value === "pct" && !draft.pct ? { pct: "50" } : {}) })} />
                      {!draft.free && (
                        <Field id={`${id}-pct`} label={say("Percent off", "نسبة الخصم")}>
                          <Input id={`${id}-pct`} inputMode="numeric" value={draft.pct} onChange={(event) => edit(draft.id, { pct: event.target.value.replace(/\D/g, "").slice(0, 2) })} className="min-h-11" />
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
                    <Field id={`${id}-off`} label={draft.offBy === "pct" ? say("Percent off", "نسبة الخصم") : say(`Amount off (${unit})`, `مبلغ الخصم (${unit})`)}>
                      <Input id={`${id}-off`} inputMode="decimal" value={draft.off} onChange={(event) => edit(draft.id, { off: event.target.value.replace(/[^\d.]/g, "") })} className="min-h-11" />
                    </Field>
                  </div>
                )}
                <p className="text-sm font-medium">{say("When it applies", "متى يعمل")}</p>
                <Field id={`${id}-min`} label={say(`Minimum order (${unit}, optional)`, `الحد الأدنى للطلب (${unit}، اختياري)`)}>
                  <Input id={`${id}-min`} inputMode="decimal" value={draft.min} onChange={(event) => edit(draft.id, { min: event.target.value.replace(/[^\d.]/g, "") })} className="min-h-11" />
                </Field>
                <Chips label={say("Order types (none picked means all)", "أنواع الطلب (بدون اختيار يعني الكل)")} selected={draft.modes}
                  options={MODES.map(([value, en, ar]) => ({ value, label: say(en, ar) }))}
                  onToggle={(value, next) => edit(draft.id, { modes: next ? [...draft.modes, value] : draft.modes.filter((mode) => mode !== value) })} />
                <Chips label={say("Days (none picked means every day)", "الأيام (بدون اختيار يعني كل يوم)")} selected={draft.days}
                  options={DAYS.map(([value, en, ar]) => ({ value, label: say(en, ar) }))}
                  onToggle={(value, next) => edit(draft.id, { days: next ? [...draft.days, value] : draft.days.filter((day) => day !== value) })} />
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
