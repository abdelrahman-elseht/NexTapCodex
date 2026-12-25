// The shapes of "What to do" (docs/specs/ui-refactor/SALES_SCREEN.md): what the Worker's advice read answers
// (domain/order-advice.ts) and what each suggestion file gives the page.
import type { OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";
import type { OfferStart } from "../../screens/live-editor/editors/offer-start";
import type { Tone } from "../change";
import type { Money, SalesData } from "../sales";
import type { Locale } from "../sales-copy";

export type WaitingOrder = { id: string; at: number; day: string; hour: number; table: string; mode?: "delivery" | "pickup"; items: Array<[name: string, quantity: number, id?: string]>;
  total?: number; currency?: string };
export type StoppedRegular = { name: string; phone: string; orders: number; lastDay: string; monthly: Money };
type AloneItem = { id?: string; name: string };
export type SlowHours = { hour: number; minutes: number; cancelled: number; money: Money };
export type OnceGuest = { name: string; phone: string; lastDay: string };
export type AdviceAnswer = { today: string; confirmed: number;
  waiting: { orders: number; money: Money; peak: { hour: number; orders: number } | null; list: WaitingOrder[] };
  stopped: StoppedRegular[];
  together: { item: AloneItem; orders: number; partner: AloneItem & { minor: number; currency: string } } | null;
  slow: SlowHours | null;
  once: { people: number; money: Money; list: OnceGuest[] };
  /** The published checkout offers on and running today. */
  offers: OrderDeal[];
  failed?: string[] };

export type AdviceInput = { advice: AdviceAnswer; data: SalesData; currency: string; locale: Locale;
  /** Days since the first day with money. */
  age: number;
  /** An item's name as the page shows it: the menu's Arabic name on the Arabic page. */
  itemName: (item: { id?: string | undefined; name: string }) => string;
  /** Phone numbers this phone was told not to message. */
  skipped: ReadonlySet<string> };

/** One thing to do: what it is worth, a short title for its line, one sentence and one button. `amount` is in the café's
 * currency, 0 when unknown or when it has none; `unit` says over what time ("a month", "in 30 days"). The sentence says the
 * amount and the time too. `tone` colours it by what it means (bad: money being lost; watch; good: a chance to earn; same:
 * only to know), `sign` is put before the amount, and `tip` says what to do about it. */
export type Advice = { kind: "do"; id: string; amount: number; unit: string; title: string; line: string; button: string; tip: string; tone: Tone; sign: 1 | -1 | 0 } & (
  { go: "orders" | "message" | "once" | "busy" | "unsold" | "phones" } | { go: "item"; key: string } | { go: "offers"; start: OfferStart });
/** Not enough data yet: when it will be ready, never a guess. */
export type Waiting = { kind: "wait"; id: string; title: string; when: string };
/** A suggestion: something to do, not ready yet, or nothing to say. */
export type Suggestion = (input: AdviceInput) => Advice | Waiting | null;
