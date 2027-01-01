// Owns the limits of the loyalty settings an owner types, and the name of a gift that takes a percent or an amount off an
// order, so the owner app and the Telegram bot save the same ones. Pure, no imports. Excludes the smallest order's limit
// (loyalty-minimum.ts) and the check of a gift itself (loyalty-gift.ts).

export const STAMPS_NEEDED = { min: 2, max: 20 } as const;
/** Minutes between two stamps of one guest; 0 is no wait, the most is 30 days. */
export const COOLDOWN_MINUTES = { min: 0, max: 43_200 } as const;

type Both = { en: string; ar: string };
/** "20% off an order" in both languages; `from` is the order it starts from, already worded. */
export const orderOffName = (amount: Both, from: Both = { en: "", ar: "" }): Both => ({ en: `${amount.en} off an order${from.en}`, ar: `خصم ${amount.ar} على طلب${from.ar}` });
