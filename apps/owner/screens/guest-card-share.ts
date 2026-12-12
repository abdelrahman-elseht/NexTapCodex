// Owns the guest-facing words and links staff send about a loyalty card: the WhatsApp chat link for a guest's number, the
// prefilled message with their stamp count, and the private card link (the page address with `#card=<token>`, which the
// guest's phone keeps; the token comes from the Worker's card-link routes, routes/owner-loyalty.ts). Staff press send in
// WhatsApp themselves; nothing here sends a message.

/** The number in the form wa.me wants (country code, no +), or null when the country is unknown. The Worker stores
 * Egyptian mobiles as 01xxxxxxxxx and other international numbers as digits without the +. */
export function whatsappNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (/^01\d{9}$/.test(digits)) return `20${digits.slice(1)}`;
  if (digits.startsWith("0") || !/^\d{8,15}$/.test(digits)) return null;
  return digits;
}

/** A link that opens a WhatsApp chat with the guest, with the message typed in and not sent. */
export function whatsappLink(phone: string, message = ""): string | null {
  const number = whatsappNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}

/** The guest's private card address: the page address (relative locally) with the token after `#`, never sent to a server. */
export function cardAddress(pageUrl: string | null, token: string, origin = globalThis.location?.origin ?? "https://nextap.invalid"): string | null {
  if (!pageUrl || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
  try {
    const url = new URL(pageUrl, origin);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = `card=${token}`;
    return url.toString();
  } catch {
    return null;
  }
}

export type CountMessage = { ar: boolean; firstName?: string | null; stamps: number; stampsNeeded: number; rewardsReady: number;
  reward?: string | undefined; place?: string | undefined; link?: string | null | undefined };

/** The message with the guest's count, in the staff phone's language. */
export function countMessage(input: CountMessage): string {
  const name = input.firstName?.trim();
  const place = input.place?.trim();
  if (input.ar) {
    return [
      `${name ? `أهلًا ${name}، ` : "أهلًا، "}معك ${input.stamps} من ${input.stampsNeeded} أختام${place ? ` في ${place}` : ""}.`,
      input.rewardsReady > 0 ? `هديتك جاهزة${input.reward?.trim() ? `: ${input.reward.trim()}` : ""}.` : "",
      input.link ? `بطاقتك: ${input.link}` : "",
    ].filter(Boolean).join("\n");
  }
  return [
    `${name ? `Hi ${name}, ` : "Hi, "}you have ${input.stamps} of ${input.stampsNeeded} stamps${place ? ` at ${place}` : ""}.`,
    input.rewardsReady > 0 ? `Your ${input.reward?.trim() || "free item"} is ready.` : "",
    input.link ? `Your card: ${input.link}` : "",
  ].filter(Boolean).join("\n");
}

/** What the Worker's order-stamp routes answer (routes/owner-loyalty.ts orderStampAnswer). */
export type OrderStampAnswer = { card: { firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number };
  rewardEn: string; rewardAr: string; link?: { token: string; url: string | null } };

/** The order card's view of a stamp: the card and the reward in the staff phone's language. The card link stays out of
 *  the message for now (owner, Dec 12): the customer page has no room to open it, so the guest gets the count as text. */
export function readOrderStamp(answer: OrderStampAnswer, ar: boolean, place?: string) {
  return { ok: true as const, card: answer.card, reward: ar ? answer.rewardAr : answer.rewardEn, place, link: null };
}
