// The two white parts of the cashier's red screen (cashier-ring.tsx): the open order, dark on white, with its place very
// large (a long one scrolls inside its box and says what is below), and the other waiting orders, one line each. The words
// of the order itself are screens/order-lines.tsx's.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { arCount, enCount } from "@/apps/shared/plural";
import { CardLine, orderHeading, OrderSlip } from "../screens/order-lines";
import { linesOf } from "../screens/counter/orders/tabs";
import type { PagerOrder } from "../screens/pager-order";
import { ringCopy } from "./copy";
import { LateBadge } from "./late-badge";
import { itemCount } from "./ring-queue";
import type { CounterOrder } from "./store";

type Locale = "en" | "ar";
/** The lines shown before "+N more orders". */
const LINES = 3;

const titleOf = (order: CounterOrder, locale: Locale) => order.test ? ringCopy[locale].test : order.title || ringCopy[locale].newOrder;
/** "Table 4", "Delivery" or "Pickup", without the name. */
export const placeOf = (lines: PagerOrder, locale: Locale) => orderHeading({ ...lines, name: "" }, locale);

/** The dark block: "Table" small over the number very large, or the word "Delivery" or "Pickup". */
function Place({ lines, locale }: { lines: PagerOrder; locale: Locale }) {
  const block = "shrink-0 rounded-xl bg-neutral-950 text-center text-white";
  if (lines.mode) return <p className={`${block} px-3 py-3 text-2xl font-extrabold [@media(max-height:700px)]:py-2 [@media(max-height:700px)]:text-xl`}>{placeOf(lines, locale)}</p>;
  const size = lines.table.length > 6 ? "text-2xl" : lines.table.length > 3 ? "text-4xl" : "text-6xl [@media(max-height:700px)]:text-4xl";
  return (
    <p className={`${block} max-w-[60%] min-w-[5.75rem] px-3 pt-1 pb-2 [@media(max-height:700px)]:min-w-[4.5rem] [@media(max-height:700px)]:pt-0.5 [@media(max-height:700px)]:pb-1`}>
      <span className="block text-sm font-bold [@media(max-height:700px)]:text-xs">{locale === "ar" ? "طاولة" : "Table"}</span>{" "}
      <span className={`block leading-none font-extrabold break-words tabular-nums ${size}`}>{lines.table}</span>
    </p>
  );
}

export function RingOrder({ order, lines, locale, late, warning, before, children }: {
  order: CounterOrder; /** Null for a test ring or an order from an older app. */ lines: PagerOrder | null; locale: Locale; late: boolean;
  /** Why the last answer did not reach the server. */ warning?: string | undefined; before?: ReactNode; children?: ReactNode;
}) {
  const ar = locale === "ar";
  const scroller = useRef<HTMLDivElement>(null);
  // null: all of it is in sight. A number: how many items are still below.
  const [below, setBelow] = useState<number | null>(null);
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const measure = () => {
      if (box.scrollHeight - box.scrollTop - box.clientHeight < 8) { setBelow(null); return; }
      const edge = box.getBoundingClientRect().bottom;
      setBelow([...box.querySelectorAll("[data-ring-item]")].filter((item) => item.getBoundingClientRect().bottom > edge + 4).length);
    };
    measure();
    box.addEventListener("scroll", measure, { passive: true });
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    watch?.observe(box);
    if (box.firstElementChild) watch?.observe(box.firstElementChild);
    return () => { box.removeEventListener("scroll", measure); watch?.disconnect(); };
  }, []);
  const down = () => {
    const box = scroller.current;
    box?.scrollBy({ top: box.clientHeight * 0.8, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <div className="flex min-h-40 flex-[0_1_auto] flex-col rounded-2xl bg-white text-neutral-950" data-testid="ring-order">
      <div className="mx-4 flex shrink-0 items-center gap-3 border-b-2 border-neutral-950 py-3 [@media(max-height:700px)]:py-1.5">
        {lines && <Place lines={lines} locale={locale} />}
        <div className="grid min-w-0 flex-1 justify-items-start gap-1">
          {(!lines || lines.name) && <p className="max-w-full text-2xl font-bold break-words" dir="auto">{lines ? lines.name : titleOf(order, locale)}</p>}
          {lines?.card && <CardLine card={lines.card} locale={locale} />}
          {late && <LateBadge locale={locale} />}
        </div>
      </div>
      <div ref={scroller} className="min-h-0 overflow-y-auto overscroll-contain px-4 py-3 [@media(max-height:700px)]:py-2" data-testid="counter-ring-lines">
        <div className="grid gap-3">
          {warning && <p role="alert" data-ring-part className="text-lg font-bold text-red-700">{warning}</p>}
          {lines ? <OrderSlip order={lines} locale={locale} before={before} /> : order.body && <p className="text-xl break-words whitespace-pre-line">{order.body}</p>}
          {children}
        </div>
      </div>
      {below !== null && (
        <button type="button" onClick={down} data-testid="ring-below" className="mx-auto mb-2 min-h-11 shrink-0 [@media(max-height:700px)]:mb-1 rounded-full bg-neutral-950 px-5 text-base font-bold text-white">
          ↓ {below > 0 ? ar ? `${arCount(below, ["صنف آخر", "صنفان آخران", "أصناف أخرى", "صنفًا آخر"])} بالأسفل` : `${enCount(below, "more item")} below`
            : ar ? "المزيد بالأسفل" : "More below"}
        </button>
      )}
    </div>
  );
}

export function RingLines({ orders, locale, all, onAll, onPick, warningOf }: {
  /** The other waiting orders, oldest first. */ orders: CounterOrder[]; locale: Locale; all: boolean; onAll: () => void;
  onPick: (tag: string) => void; warningOf: (order: CounterOrder) => string | undefined;
}) {
  const ar = locale === "ar";
  const shown = all ? orders : orders.slice(0, LINES);
  const hidden = orders.length - shown.length;
  const row = "flex min-h-12 w-full items-center gap-2 py-1.5 text-start outline-none focus-visible:ring-4 focus-visible:ring-neutral-950 [@media(max-height:700px)]:min-h-11 [@media(max-height:700px)]:py-0.5";
  return (
    <ul className="max-h-[38dvh] shrink-0 divide-y divide-neutral-300 overflow-y-auto overscroll-contain rounded-2xl bg-white px-4 text-neutral-950" data-testid="ring-lines">
      {shown.map((order) => {
        const lines = linesOf(order), warning = warningOf(order);
        const items = lines ? itemCount(lines) : null;
        const count = items && (ar ? arCount(items.count, ["صنف واحد", "صنفان", "أصناف", "صنفًا"]) : enCount(items.count, "item"));
        return (
          <li key={order.tag}>
            <button type="button" className={row} data-testid="ring-line" onClick={() => onPick(order.tag)}>
              <span className="grid min-w-0 flex-1">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="shrink-0 text-xl font-extrabold">{lines ? placeOf(lines, locale) : titleOf(order, locale)}</span>
                  {lines?.name && <span className="min-w-0 truncate text-base" dir="auto">{lines.name}</span>}
                </span>
                {warning && <span className="text-sm font-bold text-red-700">{warning}</span>}
              </span>
              {items && <span className="shrink-0 text-sm">{items.more ? ar ? `أكثر من ${count}` : `${items.count}+ items` : count}</span>}
              <ChevronDown aria-hidden="true" className="size-5 shrink-0" />
            </button>
          </li>
        );
      })}
      {hidden > 0 && (
        <li>
          <button type="button" className={`${row} justify-center text-lg font-extrabold`} data-testid="ring-more" onClick={onAll}>
            {ar ? `و${arCount(hidden, ["طلب آخر", "طلبان آخران", "طلبات أخرى", "طلبًا آخر"])}` : `+${enCount(hidden, "more order")}`}
          </button>
        </li>
      )}
    </ul>
  );
}
