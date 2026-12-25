// Owns the order message as the "WhatsApp messages" screen draws it: each line as WhatsApp shows it, with the parts the
// owner can rename and the parts that come from the order, and the lines an example delivery order does not have. Not shown:
// the dine-in and service words, which nobody reads (an order at the table sends no message, and its receipt has its own
// words for both); what the owner saved for them stays. The table note is shown on the guest's receipt, so it stays here.
// Excludes the stored words and the page's own message builder (cart-order.js).
import type { VisitorMessageKey } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { EXAMPLE_ORDER } from "../editors/visitor-messages";
import type { PageLanguage } from "../translations/translation-fields";

/** A renamable part, or text that comes from the order (shown grey). */
export type Piece = { word: VisitorMessageKey } | { order: string };
export type OrderLine = { id: string; pieces: Piece[] };

const word = (key: VisitorMessageKey): Piece => ({ word: key });
const order = (text: string): Piece => ({ order: text });

export function orderLines(language: PageLanguage, currency: string): { shown: OrderLine[]; others: OrderLine[] } {
  const sample = EXAMPLE_ORDER[language];
  const money = (minor: number) => `${(minor / 100).toFixed(2)} ${currency}`;
  const labelled = (label: VisitorMessageKey, value: Piece): Piece[] => [word(label), order(": "), value];
  return {
    shown: [
      { id: "hello", pieces: [word("hello")] },
      { id: "delivery", pieces: labelled("mode", word("delivery")) },
      { id: "orderNo", pieces: labelled("orderNo", order("#1024")) },
      { id: "details", pieces: labelled("details", order(sample.address)) },
      { id: "item", pieces: [order(`• ${sample.item} × 2 — ${money(12_000)}`)] },
      { id: "confirms", pieces: [word("confirms")] },
      { id: "deliveryFees", pieces: labelled("deliveryFees", order(money(2_000))) },
      { id: "total", pieces: labelled("total", order(money(14_000))) },
    ],
    others: [
      { id: "tableNote", pieces: labelled("details", word("tableNote")) },
      { id: "pickup", pieces: labelled("mode", word("pickup")) },
      { id: "pickupNote", pieces: labelled("details", word("pickupNote")) },
      { id: "pickupLabel", pieces: labelled("details", word("pickupLabel")).concat(order(language === "ar" ? "، 5:00 م" : ", 5:00 PM")) },
      { id: "taxes", pieces: [word("taxes"), order(` (14%): ${money(1_882)}`)] },
    ],
  };
}

export const wordsIn = (line: OrderLine): VisitorMessageKey[] => line.pieces.flatMap((piece) => ("word" in piece ? [piece.word] : []));
