// Owns what an order's stamp tells the guest's own page (owner, Dec 22): the note kept on the order's row in the order book
// (the count after the stamp, and whether it completed the card) and the one-time code for the free item that stamp earned.
// The code goes only to the phone that sent the order (domain/order-book.ts guestView), and a friend's in a group order to the
// phone that showed their code (loyalty-friend-news.ts). It names the card, the stamp and how
// many free items the card had used, signed, so nothing is stored for it: it stops working once a free item is given on that
// card and when staff undo the stamp. A guest who types someone else's number gets at most the free item their own order
// completed, never a code for a card that was ready before. Staff's WhatsApp link carries such a code too (shareCode, since 2026-12-28; the lasting
// card token of older links still works). Excludes that token (loyalty-keys.ts cardToken), giving the item (loyalty-redeem.ts) and using it in an order (loyalty-gift-hold.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import type { LoyaltyCardView, LoyaltyProgram } from "./loyalty";
import { cardToken, signBytes } from "./loyalty-keys";
import type { GuestOrderView } from "./order-book";

/** The guest's card right after the order's stamp: stamps toward the next free item, stamps needed, free items ready, the
 * reward's names; w when this stamp completed the card, with c its one-time code. */
export type StampNote = { s: number; n: number; r: number; en: string; ar: string; w?: 1; c?: string; g?: 1;
  /** With `w`: the free items ready before this stamp, so staff never put on an order the gift its own stamp earned (loyalty-gift-counter.ts). */ b?: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bytesOf = (uuid: string) => Uint8Array.from(uuid.replace(/-/g, "").match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
const uuidOf = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");

/** A code's shape: 33 bytes as 44 base64url characters (a card token has 64). Short, so its QR has larger squares (the
 * guest page's film draws no code over 44 characters, site/stamp-card.js qrMatrix): the card's
 * id (16), the start of the stamp's id (8), the free items the card had used (2) and 7 bytes of HMAC over the business and
 * those. 56 bits are enough here: a guess can only be tried from a signed-in cashier's phone, one request each. */
export const WIN_CODE = /^[A-Za-z0-9_-]{44}$/;
/** Whether a value a page sent looks like a code; nothing of it is checked. */
export const isWinCode = (value: unknown): value is string => typeof value === "string" && WIN_CODE.test(value);
/** The count a code carries for a card's used free items. */
export const usedMark = (rewardsRedeemed: number) => rewardsRedeemed & 65_535;
export async function winCode(secret: string, businessId: string, cardId: string, eventId: string, used: number): Promise<string> {
  const code = new Uint8Array(33);
  code.set(bytesOf(cardId), 0);
  code.set(bytesOf(eventId).slice(0, 8), 16);
  code.set([used >> 8 & 255, used & 255], 24);
  code.set((await signBytes(secret, `win\n${businessId}\n${encode(code.slice(0, 26))}`)).slice(0, 7), 26);
  return encode(code);
}

/** No stamp has this id: a code for a gift a card has ready, not for the stamp that earned it. */
const NO_STAMP = "00000000-0000-0000-0000-000000000000";
/** A one-time code for the gift a card has ready now. It stops once that gift is given or used, so it never opens a later one. */
export const cardCode = (secret: string, businessId: string, cardId: string, rewardsRedeemed: number) => winCode(secret, businessId, cardId, NO_STAMP, rewardsRedeemed);
/** In a link the code is as long as a card token: the free-item pages already published, and older owner apps, take only that length. */
const LINK_END = "A".repeat(20);
/** What staff's WhatsApp message to the guest carries (the free-item page, `/b/<slug>/free#t=`): the ready gift's one-time code, so a link that is passed on
 * opens one gift and no later one; with nothing ready, a token that only shows the count. */
export const shareCode = async (secret: string, businessId: string, key: string, cardId: string, card: Pick<LoyaltyCardView, "rewardsReady" | "rewardsRedeemed">) =>
  card.rewardsReady > 0 ? await cardCode(secret, businessId, cardId, card.rewardsRedeemed) + LINK_END : cardToken(secret, businessId, key, "view");
/** The one-time code in what a link, or the QR of its page, carries; null for a card token. */
export const linkCode = (value: string | undefined): string | null => value?.length === 64 && value.endsWith(LINK_END) && WIN_CODE.test(value.slice(0, 44)) ? value.slice(0, 44) : null;

/** What a code names, before its signature is checked: the card, the range of keys its stamp's id is in (only the id's first 8 bytes
 * are in the code), and the free items the card had used (usedMark). Null when it is no code. */
export function winCodeParts(code: string): { cardId: string; eventFrom: string; eventTo: string; used: number } | null {
  if (!WIN_CODE.test(code)) return null;
  const bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
  const eventFrom = uuidOf(Uint8Array.from({ length: 16 }, (_, index) => index < 8 ? bytes[16 + index]! : 0));
  return { cardId: uuidOf(bytes.slice(0, 16)), eventFrom, eventTo: `${eventFrom.slice(0, 18)}~`, used: bytes[24]! << 8 | bytes[25]! };
}

/** True when the code was signed here for this business (compared in constant time). */
export async function winCodeSigned(secret: string, businessId: string, code: string): Promise<boolean> {
  const parts = winCodeParts(code);
  if (!parts) return false;
  const expected = await winCode(secret, businessId, parts.cardId, parts.eventFrom, parts.used);
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ code.charCodeAt(index);
  return difference === 0;
}

/**
 * The card a scanned code opens in this business: its phone key and the free items it had used (usedMark) when the code was made. Null
 * when the code was not signed here (it may be a card token). Refused when staff undid the stamp. The stamp log goes after 14
 * days, long after a stamp can be undone, so a missing stamp is fine. One D1 read.
 */
export async function winCodeCard(db: D1Database, secret: string, businessId: string, scanned: string): Promise<{ key: string; used: number } | null> {
  const code = linkCode(scanned) ?? scanned;
  const parts = winCodeParts(code);
  if (!parts || !await winCodeSigned(secret, businessId, code)) return null;
  const card = await db.prepare(`SELECT phone_key AS key, (SELECT undone_at FROM loyalty_events WHERE id>=? AND id<?) AS undone FROM loyalty_cards WHERE id=? AND business_id=?`)
    .bind(parts.eventFrom, parts.eventTo, parts.cardId, businessId).first<{ key: string; undone: string | null }>();
  if (!card || card.undone) throw new DomainError("card_code_invalid", 404);
  return { key: card.key, used: parts.used };
}

/** The note for the order's row. `cardId` and `eventId` are the stamp just written; `readyBefore` the free items ready before it. */
export async function stampNote(secret: string, businessId: string, input: { card: Pick<LoyaltyCardView, "stamps" | "stampsNeeded" | "rewardsReady" | "rewardsRedeemed">; cardId: string; eventId: string; readyBefore: number;
  /** The card whose gift this order used: its phone proved it holds that card's code, so it keeps one while a gift is still ready. */ giftCard?: string | undefined;
  program: Pick<LoyaltyProgram, "rewardEn" | "rewardAr" | "giftId"> }): Promise<StampNote> {
  const { card, program } = input;
  const won = card.rewardsReady > input.readyBefore;
  return { s: card.stamps % card.stampsNeeded, n: card.stampsNeeded, r: card.rewardsReady, en: program.rewardEn, ar: program.rewardAr,
    ...(won ? { w: 1 as const, b: input.readyBefore } : {}), ...(program.giftId && card.rewardsReady ? { g: 1 as const } : {}), ...((won || (card.rewardsReady && input.giftCard === input.cardId)) && UUID.test(input.cardId) && UUID.test(input.eventId)
      ? { c: won ? await winCode(secret, businessId, input.cardId, input.eventId, card.rewardsRedeemed) : await cardCode(secret, businessId, input.cardId, card.rewardsRedeemed) } : {}) };
}

/** What the public status route answers for a stamped order: the guest card's own shape (loyalty-guest.ts GuestCard). */
export const guestStamp = (note: StampNote) => ({ card: { state: "card" as const, stamps: note.s, stampsNeeded: note.n, rewardsReady: note.r, rewardEn: note.en, rewardAr: note.ar, ...(note.g ? { gift: 1 as const } : {}) },
  ...(note.w ? { won: true as const } : {}), ...(note.c ? { code: note.c } : {}) });

/** What the guest's page reads about its order, from the status route and over its live connection (order-book-object.ts) alike. */
export const guestStatus = ({ note, ...view }: GuestOrderView) => ({ ...view, ...(note ? guestStamp(note) : {}) });
