// "Sold out today" under More on the cashier phone (docs/specs/ui-refactor/CASHIER.md): the menu by category, one button
// with words per item, and a search. Written for a cashier who knows nothing about phones. SoldOutToast is the line with
// Undo that the bottom bar shows after a change. The state and requests are use-sold-out.ts.
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { foldName } from "./staff-place-list";
import { isSoldOut, itemName, type ItemProblem, type SoldItem, type SoldMenu, type SoldOut } from "./use-sold-out";

const PROBLEMS: Record<ItemProblem["kind"], [string, string]> = {
  offline: ["No internet. It was not saved. Press again.", "لا يوجد إنترنت. لم يُحفظ. اضغط مرة أخرى."],
  failed: ["It was not saved. Press again.", "لم يُحفظ. اضغط مرة أخرى."],
  gone: ["This item is no longer on the menu.", "هذا الصنف لم يعد في القائمة."],
  not_shown: ["Saved, but customers do not see it yet.", "تم الحفظ، لكن العملاء لا يرونه بعد."],
};

/** Each item once, under its first category; items with none come last. */
export function menuGroups(menu: SoldMenu, query: string, ar: boolean) {
  const typed = foldName(query);
  const found = menu.products.filter((item) => !typed || [item.title.en, item.title.ar].some((name) => name && foldName(name).includes(typed)));
  const known = new Set(menu.categories.map((category) => category.id));
  const under = (item: SoldItem) => item.categoryIds.find((id) => known.has(id)) ?? "";
  const groups = [...menu.categories.map((category) => ({ id: category.id, name: itemName(category.title, ar) })),
    { id: "", name: ar ? "أصناف أخرى" : "Other items" }];
  return groups.map((group) => ({ ...group, items: found.filter((item) => under(item) === group.id) })).filter((group) => group.items.length);
}

export function SoldOutPage({ ar, soldOut, onBack }: { ar: boolean; soldOut: SoldOut; onBack: () => void }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [query, setQuery] = useState("");
  // For the lesson: only an item marked on this visit says it was saved.
  const marked = useRef(new Set<string>());
  const { menu, loadFailed, saving, problems } = soldOut;
  const Back = ar ? ChevronRight : ChevronLeft;
  const groups = menu ? menuGroups(menu, query, ar) : [];
  return (
    <div className="grid gap-3" data-testid="cashier-sold-out" data-help="counter.sold-out.page">
      <Button type="button" variant="ghost" size="touch" className="justify-self-start -ms-3" data-testid="sold-out-back" data-help="tour.counter.sold-out.back" onClick={onBack}>
        <Back aria-hidden="true" className="size-5" />{tr("Back", "رجوع")}
      </Button>
      <h1 className="text-2xl font-bold">{tr("Sold out today", "نفد اليوم")}</h1>
      <p data-help="tour.counter.sold-out.until" className="text-sm text-muted-foreground">{tr("Ran out? Press Sold out. It comes back by itself at 4 AM.", "انتهى الصنف؟ اضغط «نفد». يعود وحده الساعة 4 صباحًا.")}</p>
      {loadFailed && (
        <div className="grid justify-items-start gap-2" role="alert" data-help="tour.counter.sold-out.failed">
          <p className="text-sm font-medium text-destructive">{tr("The menu did not load. Check the internet.", "لم تُفتح القائمة. تأكد من الإنترنت.")}</p>
          <Button type="button" variant="outline" size="touch" onClick={() => void soldOut.load()}>{tr("Try again", "حاول مرة أخرى")}</Button>
        </div>
      )}
      {!menu && !loadFailed && <p className="text-sm text-muted-foreground" role="status">{tr("Loading…", "جارٍ التحميل…")}</p>}
      {menu && !menu.published && <p className="text-sm" data-testid="sold-out-unpublished" data-help="counter.sold-out.unpublished">{tr("The customer page is not published yet. Ask the owner to publish it.", "صفحة العملاء لم تُنشر بعد. اطلب من المالك نشرها.")}</p>}
      {menu?.published && menu.products.length === 0 && <p className="text-sm" data-help="counter.sold-out.empty">{tr("There are no items on the menu yet.", "لا توجد أصناف في القائمة بعد.")}</p>}
      {menu && menu.products.length > 0 && (
        <div className="relative" data-help="tour.counter.sold-out.search">
          <Search aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" dir="auto" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label={tr("Search items", "ابحث عن صنف")} placeholder={tr("Search items", "ابحث عن صنف")}
            className={cn("h-12 border-0 bg-muted text-base", ar ? "pl-3 pr-10 text-right" : "pl-10 pr-3 text-left")} />
        </div>
      )}
      {menu && menu.products.length > 0 && groups.length === 0 && <p className="text-sm" role="status">{tr("No item with that name.", "لا يوجد صنف بهذا الاسم.")}</p>}
      {groups.map((group) => (
        <section key={group.id} className="grid">
          <h2 className="pt-2 text-sm font-semibold text-muted-foreground"><bdi>{group.name}</bdi></h2>
          <ul className="divide-y">
            {group.items.map((item) => {
              const out = isSoldOut(item);
              const problem = problems[item.id];
              const busy = saving.includes(item.id);
              return (
                <li key={item.id} className="grid gap-1 py-2" data-testid="sold-out-item">
                  <div className="flex min-h-12 items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-base font-medium break-words"><bdi>{itemName(item.title, ar)}</bdi></span>
                      {out && <span className="block text-sm font-medium text-destructive">{tr("Sold out until 4 AM", "نفد حتى الساعة 4 صباحًا")}</span>}
                    </span>
                    {/* the page tour lights one button of each kind; the lesson follows the button itself */}
                    <span className="shrink-0" data-help={out ? "tour.counter.sold-out.again" : "tour.counter.sold-out.mark"}>
                    <Button type="button" variant={out ? "default" : "outline"} size="touch" className="shrink-0" disabled={busy}
                      data-testid="sold-out-toggle" data-help="counter.sold-out.toggle" data-help-item={item.id}
                      data-help-state={busy ? "saving" : !marked.current.has(item.id) ? undefined : problem ? "failed" : out ? "saved" : undefined}
                      onClick={() => { marked.current.add(item.id); void soldOut.set(item, !out); }}>
                      {busy ? tr("Saving…", "جارٍ الحفظ…") : out ? tr("Sell again", "إعادة البيع") : tr("Sold out", "نفد")}
                    </Button>
                    </span>
                  </div>
                  {problem && !busy && (
                    <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
                      <p className="min-w-0 text-sm font-medium text-destructive">{PROBLEMS[problem.kind][ar ? 1 : 0]}</p>
                      {problem.kind === "not_shown" && <Button type="button" variant="outline" size="touch" onClick={() => void soldOut.set(item, problem.soldOut)}>{tr("Try again", "حاول مرة أخرى")}</Button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function SoldOutToast({ ar, soldOut }: { ar: boolean; soldOut: SoldOut }) {
  const toast = soldOut.toast;
  if (!toast) return null;
  const name = itemName(toast.item.title, ar);
  return (
    <div className="nx-rise flex min-h-12 items-center justify-between gap-3 rounded-lg bg-foreground ps-3 pe-1 text-background" role="status" data-testid="sold-out-toast">
      <span className="min-w-0 py-2 text-sm font-medium break-words">
        <bdi>{name}</bdi>: {toast.soldOut ? (ar ? "لا يمكن للعملاء طلبه الآن." : "customers can't order it now.") : (ar ? "يمكن للعملاء طلبه الآن." : "customers can order it now.")}
      </span>
      <Button type="button" variant="ghost" size="touch" className="shrink-0 text-base font-bold text-background hover:bg-background/15 hover:text-background"
        onClick={() => void soldOut.set(toast.item, !toast.soldOut, true)}>{ar ? "تراجع" : "Undo"}</Button>
    </div>
  );
}
