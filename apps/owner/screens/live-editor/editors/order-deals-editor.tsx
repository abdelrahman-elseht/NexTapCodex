// Owns the owner's checkout offers editor (profile-view `orderDeals`), shown under the order charges: add free delivery or
// buy X get Y free, pick the days, dates, minimum order and (buy-get) items, switch each on or off, or delete it.
// Excludes validation rules and the "on today" rule (Worker domain/order-deals.ts), the cart math (public site cart-order.js)
// and saving the profile (the screen commits the model). The model changes only while every offer is complete.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { dealHasEnded, dealIsLive, validateOrderDeals, type OrderDeal, type OrderDealKind } from "@/workers/phase1-foundation/src/domain/order-deals";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { loadCatalog, type CatalogState } from "./catalog-api";
import { Chips, Field, Segmented, Switch } from "./controls";
import { currencyLabel, pageCurrency } from "./currency";
import type { EditorProps } from "./types";

/** What the owner types; numbers stay text until the offer is complete. */
type Draft = { id: string; kind: OrderDealKind; on: boolean; from: string; to: string; days: string[]; min: string; productIds: string[]; buy: string; get: string };

// Saturday first, as the week reads in Egypt; values are Date.getDay() numbers.
const DAYS: Array<[string, string, string]> = [["6", "Sat", "السبت"], ["0", "Sun", "الأحد"], ["1", "Mon", "الاثنين"], ["2", "Tue", "الثلاثاء"], ["3", "Wed", "الأربعاء"], ["4", "Thu", "الخميس"], ["5", "Fri", "الجمعة"]];
const KIND_LABELS: Record<OrderDealKind, [string, string]> = { free_delivery: ["Free delivery", "توصيل مجاني"], buy_get: ["Buy and get free", "اشترِ واحصل مجانًا"] };

function draftOf(deal: OrderDeal): Draft {
  return {
    id: deal.id, kind: deal.kind, on: deal.on, from: deal.from ?? "", to: deal.to ?? "",
    days: (deal.days ?? []).map(String), min: deal.minSubtotalMinor ? String(deal.minSubtotalMinor / 100) : "",
    productIds: deal.productIds ?? [], buy: String(deal.buy ?? 1), get: String(deal.get ?? 1),
  };
}

/** The stored offer, or the reason it is not complete yet. */
function dealOf(draft: Draft, locale: Locale): OrderDeal | string {
  const min = draft.min.trim() === "" ? undefined : Math.round(Number(draft.min) * 100);
  if (min !== undefined && !(Number.isFinite(min) && min > 0)) return pick(locale, "Enter a minimum order above 0, or leave it empty.", "أدخل حدًا أدنى أكبر من 0، أو اتركه فارغًا.");
  if (draft.from && draft.to && draft.from > draft.to) return pick(locale, "The last day must come after the first day.", "يجب أن يأتي آخر يوم بعد أول يوم.");
  const deal: OrderDeal = {
    id: draft.id, kind: draft.kind, on: draft.on,
    ...(draft.from ? { from: draft.from } : {}), ...(draft.to ? { to: draft.to } : {}),
    ...(draft.days.length && draft.days.length < 7 ? { days: draft.days.map(Number) } : {}),
    ...(min !== undefined ? { minSubtotalMinor: min } : {}),
  };
  if (draft.kind === "buy_get") {
    const buy = Number(draft.buy), get = Number(draft.get);
    if (![buy, get].every((count) => Number.isInteger(count) && count >= 1 && count <= 9)) return pick(locale, "Buy and get must each be 1 to 9.", "الشراء والمجاني يجب أن يكون كل منهما من 1 إلى 9.");
    if (!draft.productIds.length) return pick(locale, "Pick at least one item.", "اختر منتجًا واحدًا على الأقل.");
    Object.assign(deal, { productIds: draft.productIds, buy, get });
  }
  return deal;
}

export function OrderDealsEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const unit = currencyLabel(pageCurrency(model), locale);
  const [drafts, setDrafts] = useState<Draft[]>(() => ((model.orderDeals as OrderDeal[] | undefined) ?? []).map(draftOf));
  const [open, setOpen] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogState | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadCatalog(ctx).then((value) => { if (!cancelled) setCatalog(value); }).catch(() => undefined);
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  const results = drafts.map((draft) => dealOf(draft, locale));
  function update(next: Draft[]) {
    setDrafts(next);
    const deals = next.map((draft) => dealOf(draft, locale));
    if (deals.some((deal) => typeof deal === "string")) return;
    try { validateOrderDeals(deals); } catch { return; }
    onChange({ ...model, orderDeals: deals.length ? deals : undefined } as ProfileModel);
  }
  const edit = (id: string, change: Partial<Draft>) => update(drafts.map((draft) => (draft.id === id ? { ...draft, ...change } : draft)));

  function add(kind: OrderDealKind) {
    const id = `d${Date.now().toString(36)}`;
    update([...drafts, { id, kind, on: true, from: "", to: "", days: [], min: "", productIds: [], buy: "1", get: "1" }]);
    setOpen(id);
  }

  const productName = (id: string) => {
    const product = catalog?.products.find((entry) => entry.id === id);
    return product ? product.title[locale] || product.title.en || product.title.ar : pick(locale, "Removed item", "منتج محذوف");
  };

  function summary(draft: Draft, result: OrderDeal | string): string {
    const parts = [
      draft.kind === "buy_get" ? pick(locale, `Buy ${draft.buy} get ${draft.get} free`, `اشترِ ${draft.buy} واحصل على ${draft.get} مجانًا`) : pick(locale, "Free delivery", "توصيل مجاني"),
      draft.days.length && draft.days.length < 7 ? DAYS.filter(([value]) => draft.days.includes(value)).map((day) => pick(locale, day[1], day[2])).join(pick(locale, ", ", "، ")) : pick(locale, "every day", "كل يوم"),
      draft.min ? pick(locale, `from ${draft.min} ${unit}`, `من ${draft.min} ${unit}`) : "",
      draft.from || draft.to ? `${draft.from || "…"} → ${draft.to || "…"}` : "",
    ].filter(Boolean);
    if (typeof result === "string") return result;
    const now = new Date();
    const state = !draft.on ? pick(locale, "Off", "متوقف") : dealHasEnded(result, now) ? pick(locale, "Ended", "انتهى")
      : dealIsLive(result, now) ? pick(locale, "On today", "يعمل اليوم") : pick(locale, "Not today", "ليس اليوم");
    return `${parts.join(" · ")} · ${state}`;
  }

  return (
    <section className="grid gap-3 border-t pt-4" aria-labelledby="order-deals-title">
      <div className="grid gap-1">
        <h3 id="order-deals-title" className="text-base font-semibold">{pick(locale, "Offers at checkout", "عروض الطلب")}</h3>
        <p className="text-sm text-muted-foreground">{pick(locale, "Guests see these in the cart, and they apply by themselves when the order fits. Free delivery needs a delivery fee above.", "يرى العملاء هذه العروض في السلة، وتُطبَّق تلقائيًا عندما يناسبها الطلب. التوصيل المجاني يحتاج رسوم توصيل بالأعلى.")}</p>
      </div>
      {drafts.map((draft, index) => {
        const result = results[index]!;
        const id = `deal-${draft.id}`;
        return (
          <article key={draft.id} className="grid gap-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <button type="button" className="grid min-h-11 flex-1 text-start" aria-expanded={open === draft.id} onClick={() => setOpen(open === draft.id ? null : draft.id)}>
                <span className="text-sm font-medium">{pick(locale, KIND_LABELS[draft.kind][0], KIND_LABELS[draft.kind][1])}</span>
                <span className={typeof result === "string" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{summary(draft, result)}</span>
              </button>
              <Switch checked={draft.on} onCheckedChange={(on) => edit(draft.id, { on })} label={pick(locale, "Offer on", "العرض يعمل")} />
            </div>
            {open === draft.id && (
              <div className="grid gap-3">
                {draft.kind === "buy_get" && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id={`${id}-buy`} label={pick(locale, "Buy", "اشترِ")}><Input id={`${id}-buy`} inputMode="numeric" value={draft.buy} onChange={(event) => edit(draft.id, { buy: event.target.value.replace(/\D/g, "").slice(0, 1) })} className="min-h-11" /></Field>
                      <Field id={`${id}-get`} label={pick(locale, "Get free", "واحصل مجانًا")}><Input id={`${id}-get`} inputMode="numeric" value={draft.get} onChange={(event) => edit(draft.id, { get: event.target.value.replace(/\D/g, "").slice(0, 1) })} className="min-h-11" /></Field>
                    </div>
                    <p className="text-sm text-muted-foreground">{pick(locale, "Any mix of the items below counts. The cheapest ones go free.", "أي مزيج من المنتجات التالية يُحتسب. الأرخص يكون مجانًا.")}</p>
                    {catalog ? (
                      <Chips
                        label={pick(locale, "Items in this offer", "المنتجات في هذا العرض")}
                        selected={draft.productIds}
                        options={[...catalog.products.map((product) => product.id), ...draft.productIds.filter((pid) => !catalog.products.some((product) => product.id === pid))]
                          .map((pid) => ({ value: pid, label: productName(pid) }))}
                        onToggle={(pid, next) => edit(draft.id, { productIds: next ? [...draft.productIds, pid] : draft.productIds.filter((entry) => entry !== pid) })}
                      />
                    ) : <p role="status" className="text-sm text-muted-foreground">{pick(locale, "Loading items", "جار تحميل المنتجات")}</p>}
                  </>
                )}
                <Field id={`${id}-min`} label={pick(locale, `Minimum order (${unit}, optional)`, `الحد الأدنى للطلب (${unit}، اختياري)`)}>
                  <Input id={`${id}-min`} inputMode="decimal" value={draft.min} onChange={(event) => edit(draft.id, { min: event.target.value.replace(/[^\d.]/g, "") })} className="min-h-11" />
                </Field>
                <Chips
                  label={pick(locale, "Days (none picked means every day)", "الأيام (بدون اختيار يعني كل يوم)")}
                  selected={draft.days}
                  options={DAYS.map(([value, en, ar]) => ({ value, label: pick(locale, en, ar) }))}
                  onToggle={(value, next) => edit(draft.id, { days: next ? [...draft.days, value] : draft.days.filter((day) => day !== value) })}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Field id={`${id}-from`} label={pick(locale, "First day (optional)", "أول يوم (اختياري)")}><Input id={`${id}-from`} type="date" value={draft.from} onChange={(event) => edit(draft.id, { from: event.target.value })} className="min-h-11" /></Field>
                  <Field id={`${id}-to`} label={pick(locale, "Last day (optional)", "آخر يوم (اختياري)")}><Input id={`${id}-to`} type="date" value={draft.to} onChange={(event) => edit(draft.id, { to: event.target.value })} className="min-h-11" /></Field>
                </div>
                <Button type="button" variant="outline" className="min-h-11 text-destructive" onClick={() => { update(drafts.filter((entry) => entry.id !== draft.id)); setOpen(null); }}>
                  {pick(locale, "Delete offer", "حذف العرض")}
                </Button>
              </div>
            )}
          </article>
        );
      })}
      {drafts.length < 10 && (
        <Segmented
          label={pick(locale, "Add an offer", "أضف عرضًا")}
          value={"" as OrderDealKind}
          options={(["free_delivery", "buy_get"] as const).map((kind) => ({ value: kind, label: pick(locale, `+ ${KIND_LABELS[kind][0]}`, `+ ${KIND_LABELS[kind][1]}`) }))}
          onChange={add}
        />
      )}
    </section>
  );
}
