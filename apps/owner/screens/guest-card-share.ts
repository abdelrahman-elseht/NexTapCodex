// Owns the guest-facing words and links staff send about a loyalty card: the WhatsApp chat link for a guest's number, the
// prefilled message with their stamp count, and the private card link (the page address with `#card=<token>`, which the
// guest's phone keeps; the token comes from the Worker's card-link routes, routes/owner-loyalty.ts), and the free-item link
// (`<page>/free#t=<token>`, a page that only shows the cashier a QR of the token) once a free item is ready. Staff press
// send in WhatsApp themselves; nothing here sends a message.

/** The free item's name inside a sentence: "a free coffee", not "A free coffee". */
export const inSentence = (reward: string) => reward.trim().replace(/^(An?|Free|The)\b/, (word) => word.toLowerCase());
/** The name without its article, for "the free coffee" and "Your free coffee is ready". */
export const bareName = (reward: string) => inSentence(reward).replace(/^(a|an|the) /, "");

/** The number in the form wa.me wants (country code, no +), or null when the country is unknown. The Worker stores
 * Egyptian mobiles as 01xxxxxxxxx and other international numbers as digits without the +. */
export function whatsappNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (/^01\d{9}$/.test(digits)) return `20${digits.slice(1)}`;
  if (digits.startsWith("0") || !/^\d{8,15}$/.test(digits)) return null;
  return digits;
}

/** A tel: link that starts a phone call to the guest (owner, Dec 13: a Call button beside WhatsApp). A local 01x number
 * is dialled as it is; any other is dialled with its country code (+). Null when it is not a phone number. */
export function callLink(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (/^0\d{7,14}$/.test(digits)) return `tel:${digits}`;
  return /^\d{8,15}$/.test(digits) ? `tel:+${digits}` : null;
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

/** The guest's free-item page: the page address (the cafe's own host; relative locally) with /free and the token after
 * `#t=`, so the token never reaches a server log. Null without a page address or with a malformed token. */
export function freeItemAddress(pageUrl: string | null | undefined, token: string, origin = globalThis.location?.origin ?? "https://nextap.invalid"): string | null {
  if (!pageUrl || !/^[A-Za-z0-9_-]{64}$/.test(token)) return null;
  try {
    const url = new URL(pageUrl, origin);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/free`;
    url.search = "";
    url.hash = `t=${token}`;
    return url.toString();
  } catch {
    return null;
  }
}

/** The token in a scanned free-item code: the raw 64-character token, the 44-character one-time code the guest's page shows
 * when an order completes their card, or a free-item address carrying `#t=<token>`. */
export function freeCodeToken(raw: string): string | null {
  const value = raw.trim();
  if (/^(?:[A-Za-z0-9_-]{44}|[A-Za-z0-9_-]{64})$/.test(value)) return value;
  const hash = value.indexOf("#");
  if (hash < 0) return null;
  return /(?:^|&)t=([A-Za-z0-9_-]{64})(?:&|$)/.exec(value.slice(hash + 1))?.[1] ?? null;
}

export type CountMessage = { ar: boolean; firstName?: string | null; stamps: number; stampsNeeded: number; rewardsReady: number;
  reward?: string | undefined; place?: string | undefined; link?: string | null | undefined;
  /** The free-item page (freeItemAddress); written only while a free item is ready. */
  freeLink?: string | null | undefined };

/** "5 stamps" in Arabic: 1 ختم واحد, 2 ختمان, 3-10 أختام, 11 and up ختمًا. */
function arabicStamps(n: number): string {
  if (n === 1) return "ختم واحد";
  if (n === 2) return "ختمان";
  return n >= 3 && n <= 10 ? `${n} أختام` : `${n} ختمًا`;
}

/**
 * The thank-you message with the guest's count, in the staff phone's language. Worded for any business (not only food):
 * who thanks them, which stamp this is, and how many are left to the reward, or that the reward is ready.
 */
export function countMessage(input: CountMessage): string {
  const name = input.firstName?.trim();
  const place = input.place?.trim();
  const reward = input.reward?.trim();
  const left = Math.max(0, input.stampsNeeded - input.stamps);
  if (input.ar) {
    return [
      `${name ? `أهلًا ${name}` : "أهلًا"}، شكرًا لك${place ? ` من ${place}` : ""}!`,
      input.rewardsReady > 0 ? `هديتك جاهزة${reward ? `: ${reward}` : ""}. اعرض هذه الرسالة في زيارتك القادمة.`
        : `هذا ختمك رقم ${input.stamps} من ${input.stampsNeeded}. باقي ${arabicStamps(left)} للحصول على ${reward ? reward : "هديتك"}.`,
      input.rewardsReady > 0 && input.freeLink ? `كود هديتك للكاشير: ${input.freeLink}` : "",
      input.link ? `بطاقتك: ${input.link}` : "",
    ].filter(Boolean).join("\n");
  }
  return [
    `${name ? `Hi ${name}` : "Hi"}, thank you${place ? ` from ${place}` : ""}!`,
    input.rewardsReady > 0 ? `Your ${reward ? bareName(reward) : "reward"} is ready. Show this message on your next visit.`
      : `This is your stamp ${input.stamps} of ${input.stampsNeeded}. ${left} more to get${reward ? `: ${inSentence(reward)}` : " your reward"}.`,
    input.rewardsReady > 0 && input.freeLink ? `Your free item code for the cashier: ${input.freeLink}` : "",
    input.link ? `Your card: ${input.link}` : "",
  ].filter(Boolean).join("\n");
}

/** Stamps toward the next free item. The card keeps its raw count, so after the owner lowers the stamps needed (8 to 5)
 *  a card with 7 reads "2 of 5" with one free item ready, never "7 of 5". */
export const stampsTowardNext = (card: { stamps: number; stampsNeeded: number; rewardsReady: number }) =>
  Math.max(0, card.stamps - card.rewardsReady * card.stampsNeeded);

/** Arabic or Persian digits typed by staff become 0-9, so the WhatsApp link works for a number typed on an Arabic keyboard. */
export const latinDigits = (value: string) => value.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String((d.charCodeAt(0) & 0xf) % 10));

/** What the Worker's order-stamp routes answer (routes/owner-loyalty.ts orderStampAnswer). */
export type OrderStampAnswer = { eventId?: string; card: { firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number };
  rewardEn: string; rewardAr: string; link?: { token: string; url: string | null }; /** The group guests' cards stamped with it. */ groupStamped?: number };

/** The order card's view of a stamp: the card and the reward in the staff phone's language. The card link stays out of
 *  the message for now (owner, Dec 12): the customer page has no room to open it, so the guest gets the count as text.
 *  Once a free item is ready, the free-item link goes in (freeItemAddress). */
export function readOrderStamp(answer: OrderStampAnswer, ar: boolean, place?: string) {
  const freeLink = answer.card.rewardsReady > 0 && answer.link ? freeItemAddress(answer.link.url, answer.link.token) : null;
  return { ok: true as const, card: answer.card, ...(answer.eventId ? { eventId: answer.eventId } : {}), reward: ar ? answer.rewardAr : answer.rewardEn, place, link: null, freeLink,
    ...(typeof answer.groupStamped === "number" ? { groupStamped: answer.groupStamped } : {}) };
}
