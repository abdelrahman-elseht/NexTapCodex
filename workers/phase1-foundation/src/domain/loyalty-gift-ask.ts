// Owns how a cashier with no scanned code gets the customer's approval for a gift on their order (owner, Dec 30): the cashier asks,
// which holds and spends nothing; the customer answers on the phone that sent the order, with their PIN or a no; a right PIN puts
// the gift on in the asking cashier's name (loyalty-gift-counter.ts). Nothing told to staff says anything of the PIN. Routes:
// routes/owner-counter-gift.ts and routes/loyalty-pin.ts. Excludes the request's row (order-book-ask.ts) and the PIN (loyalty-pin.ts).
import { applyCounterGift, previewCounterGift, type CounterPlace, type GiftApplied, type GiftPreview } from "./loyalty-gift-counter";
import { tryPin } from "./loyalty-pin";
import { ASK_MS, askFrom, type GiftAsk, type StaffGift } from "./order-book-ask";

export type AskResult = { ok: true; asked: StaffGift } | { ok: false; error: NonNullable<GiftPreview["reason"]> | "prices_changed"; preview: GiftPreview };

/** A request for the order's gift at `expectTotalMinor`, under every rule of the preview; it replaces one before it. */
export async function askGift(place: CounterPlace, orderId: string, expectTotalMinor: number): Promise<AskResult> {
  const preview = await previewCounterGift(place, orderId);
  if (!preview.usable) return { ok: false, error: preview.reason!, preview };
  if (preview.withGiftMinor !== expectTotalMinor) return { ok: false, error: "prices_changed", preview };
  const ask: GiftAsk = { i: place.actor.cashierId!, n: place.actor.cashierName, g: [preview.gift!.en, preview.gift!.ar], t: preview.totalMinor!, w: preview.withGiftMinor,
    c: preview.currency!, at: place.now.getTime() };
  // another phone put a gift on it a moment ago
  if (!await place.orders.swapAsk(orderId, JSON.stringify(ask))) return { ok: false, error: "has_gift", preview: await previewCounterGift(place, orderId) };
  return { ok: true, asked: await place.orders.staffGift(orderId) };
}

/** The cashier takes a request back. False when nothing waits to be taken back: never asked, or answered first. */
export async function takeBackAsk(place: CounterPlace, orderId: string): Promise<boolean> {
  const row = await place.orders.readAsk(orderId), ask = askFrom(row?.text);
  return ask !== undefined && !ask.s && place.orders.swapAsk(orderId, null, row!.text!);
}

/** The guest's page and its order; `actor` is filled in from the request, so the gift is recorded under the cashier who asked. */
export type AnswerPlace = Omit<CounterPlace, "actor"> & { businessId: string; pageId: string };
export type AskAnswer = { ok: true; declined: true } | { ok: true; applied: GiftApplied }
  | { ok: false; error: "not_found" | "no_ask" | Extract<Awaited<ReturnType<typeof applyCounterGift>>, { ok: false }>["error"] };

/** The customer's answer from `device` (order-book-ask.ts readAsk). A wrong PIN and a locked number are thrown by tryPin and leave
 * the request waiting; every other answer ends it. Of two answers at once one wins. */
export async function answerAsk(place: AnswerPlace, orderId: string, device: string, by: { decline: true } | { pin: string; phoneSecret: string }): Promise<AskAnswer> {
  const row = await place.orders.readAsk(orderId, device);
  if (!row?.mine) return { ok: false, error: "not_found" };
  const ask = askFrom(row.text);
  if (!ask || ask.s || place.now.getTime() >= ask.at + ASK_MS) return { ok: false, error: "no_ask" };
  const become = (change: Partial<GiftAsk>) => JSON.stringify({ ...ask, ...change });
  if ("decline" in by) return await place.orders.swapAsk(orderId, become({ s: "declined" }), row.text!) ? { ok: true, declined: true } : { ok: false, error: "no_ask" };
  const cashier: CounterPlace = { ...place, actor: { businessId: place.businessId, pageId: place.pageId, cashierId: ask.i, cashierName: ask.n } };
  // an order cancelled or closed since has no card to check a PIN against: it is told why, by the preview's own rules
  if (!row.open || !row.claimKey) {
    const reason = (await previewCounterGift(cashier, orderId)).reason ?? "no_number";
    await place.orders.swapAsk(orderId, become({ s: "refused", r: reason }), row.text!);
    return { ok: false, error: reason };
  }
  // the card of the order's own number; a number with no PIN set reads like a wrong one, as everywhere (loyalty-pin.ts)
  const card = await tryPin(place.db, by.phoneSecret, place.businessId, row.claimKey, by.pin, place.now);
  const answering = become({ s: "answering" });
  if (!await place.orders.swapAsk(orderId, answering, row.text!)) return { ok: false, error: "no_ask" };
  const result = await applyCounterGift(cashier, orderId, ask.w, { pinCard: card.id }).catch(async (error: unknown) => {
    // it waits again, so the customer can answer once more
    await place.orders.swapAsk(orderId, row.text!, answering).catch(() => undefined);
    throw error;
  });
  await place.orders.swapAsk(orderId, result.ok ? become({ s: "done" }) : become({ s: "refused", r: result.error }), answering);
  return result.ok ? { ok: true, applied: result } : { ok: false, error: result.error };
}
