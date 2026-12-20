// Owns the loyalty card's phone key (normalizing a typed number and its keyed hash), the guest's signed card token,
// cashier PIN hashing, and the cashier-mode cookie token. No phone number, PIN or token is stored or logged in plain
// form; see domain/loyalty.ts, domain/loyalty-guest.ts and domain/counter.ts for their use.
import { DomainError } from "./errors";

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer | Uint8Array) => Array.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** HMAC keys imported once per isolate for each secret. */
const hmacKeys = new Map<string, Promise<CryptoKey>>();
const hmacKey = (secret: string) => {
  let key = hmacKeys.get(secret);
  if (!key) { key = crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); hmacKeys.set(secret, key); }
  return key;
};

/** Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits become 0-9, so a number typed on an Arabic keyboard matches. */
export function asciiDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}

/**
 * One canonical form per phone number: digits only; a leading + or 00 is dropped; an Egyptian number written with the
 * country code (+20 1x xxxx xxxx) or without its leading 0 (1x xxxx xxxx) becomes its local form (01x xxxx xxxx), so
 * every way of typing it finds the same card.
 * Returns null when the result is not 7 to 15 digits.
 */
export function normalizePhone(raw: string): string | null {
  // A number copied from WhatsApp or contacts on an Arabic phone carries invisible direction marks (U+200E, U+202A...)
  // and may use a non-breaking hyphen; those are dropped or read as a separator before the checks.
  const trimmed = asciiDigits(raw).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/[\u2010-\u2015]/g, "-").trim();
  if (trimmed.length > 40 || /[^0-9+\s().-]/.test(trimmed)) return null;
  // A + may only lead the number, after any opening bracket: "(+20) 10..." is fine, "010+123" is not.
  const compact = trimmed.replace(/[\s().-]/g, "");
  if (compact.lastIndexOf("+") > 0) return null;
  let digits = compact.replace(/[^0-9]/g, "");
  let international = compact.startsWith("+");
  if (!international && digits.startsWith("00")) { digits = digits.slice(2); international = true; }
  // Egypt: +20 1x xxxx xxxx (or 20 1x... without the +, or +20 01x... with the local 0 kept) is 01x xxxx xxxx.
  if ((international || digits.length === 12) && /^201\d{9}$/.test(digits)) digits = "0" + digits.slice(2);
  else if (international && /^2001\d{9}$/.test(digits)) digits = digits.slice(2);
  // A local mobile typed without its leading 0 (10 1234 5678) is the same number; no other country's 10-digit number
  // written without a country code starts with 10, 11, 12 or 15.
  else if (!international && /^1[0125]\d{8}$/.test(digits)) digits = "0" + digits;
  return /^\d{7,15}$/.test(digits) ? digits : null;
}

/** The key that signs phone hashes. Local runs without a secret use a fixed demo key; elsewhere it must be configured. */
export function loyaltyPhoneSecret(env: { APP_ENV: string; LOYALTY_PHONE_KEY?: string }): string {
  if (env.LOYALTY_PHONE_KEY && env.LOYALTY_PHONE_KEY.length >= 32) return env.LOYALTY_PHONE_KEY;
  if (env.APP_ENV === "local") return "nextap-local-demo-loyalty-phone-key-not-for-production";
  throw new DomainError("loyalty_not_configured", 503);
}

/** The key that signs guest card tokens: LOYALTY_CARD_KEY when set, otherwise the phone key. Setting or changing
 * LOYALTY_CARD_KEY switches off every card token guests' phones hold (their cards and counts stay); the phone key never
 * changes, because cards are found by it. */
export function loyaltyCardSecret(env: { APP_ENV: string; LOYALTY_PHONE_KEY?: string; LOYALTY_CARD_KEY?: string }): string {
  if (env.LOYALTY_CARD_KEY && env.LOYALTY_CARD_KEY.length >= 32) return env.LOYALTY_CARD_KEY;
  return loyaltyPhoneSecret(env);
}

/** HMAC-SHA256 of the business and the canonical number: the same guest has unrelated keys in two businesses. */
export async function phoneKey(secret: string, businessId: string, canonicalPhone: string): Promise<string> {
  return hex(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(`${businessId}\n${canonicalPhone}`)));
}

/** A cashier PIN: 4 to 6 digits (Arabic digits accepted). */
export function normalizePin(raw: string): string | null {
  const pin = asciiDigits(raw).trim();
  return /^\d{4,6}$/.test(pin) ? pin : null;
}

const PIN_ITERATIONS = 20_000;

export async function hashPin(pin: string, saltHex?: string): Promise<{ salt: string; hash: string }> {
  const salt = saltHex ?? hex(crypto.getRandomValues(new Uint8Array(16)));
  const material = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: PIN_ITERATIONS }, material, 256);
  return { salt, hash: hex(bits) };
}

export async function verifyPin(pin: string, salt: string, expectedHash: string): Promise<boolean> {
  const { hash } = await hashPin(pin, salt);
  if (hash.length !== expectedHash.length) return false;
  let difference = 0;
  for (let index = 0; index < hash.length; index += 1) difference |= hash.charCodeAt(index) ^ expectedHash.charCodeAt(index);
  return difference === 0;
}

/**
 * What a card token may do. "card": the token staff send to the guest's own WhatsApp (card link, stamp message); it shows
 * the card and the cashier can scan it to give the free item. "view": the token an order answers with, for whatever number
 * was typed (there is no SMS check), so it only shows the count on the guest page and never redeems.
 */
export type CardTokenPurpose = "card" | "view";

const cardMac = async (secret: string, businessId: string, phoneKeyHex: string, purpose: CardTokenPurpose) =>
  new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(`${purpose}\n${businessId}\n${phoneKeyHex}`))).slice(0, 16);

/**
 * The guest's private card token: the card's phone key (32 bytes) and 16 bytes of HMAC over the business and that key,
 * as 64 base64url characters. Nothing is stored for it, so it costs no database write, and one guest always gets the same
 * token. The phone key cannot be turned back into a number without the phone secret.
 */
export async function cardToken(secret: string, businessId: string, phoneKeyHex: string, purpose: CardTokenPurpose = "card"): Promise<string> {
  const key = Uint8Array.from(phoneKeyHex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
  const token = new Uint8Array(48);
  token.set(key, 0);
  token.set(await cardMac(secret, businessId, phoneKeyHex, purpose), 32);
  return base64url(token);
}

/** The phone key a token names, without checking it: the guest route reads the business from the page, then checks. */
export function cardTokenKey(token: string): string | null {
  if (!/^[A-Za-z0-9_-]{64}$/.test(token)) return null;
  const bytes = Uint8Array.from(atob(token.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
  return bytes.length === 48 ? hex(bytes.slice(0, 32)) : null;
}

/** True when the token was signed for this business with this secret for one of `purposes` (compared in constant time). */
export async function cardTokenValid(secret: string, businessId: string, token: string, purposes: readonly CardTokenPurpose[] = ["card"]): Promise<boolean> {
  const key = cardTokenKey(token);
  if (!key) return false;
  let valid = false;
  for (const purpose of purposes) {
    const expected = await cardToken(secret, businessId, key, purpose);
    let difference = expected.length ^ token.length;
    for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ token.charCodeAt(index);
    valid ||= difference === 0;
  }
  return valid;
}

/**
 * The one-time reward code (owner, Dec 20): shown on the guest's order page when its stamp completed a free item, for the
 * cashier to scan. The card's phone key (32 bytes), 16 bytes of HMAC over the business, the key and the free items already
 * given, and that count (3 bytes): 68 base64url characters. Nothing is stored for it. Giving a free item raises the count,
 * and the redeem route only gives one while the count still matches (domain/loyalty.ts redeemReward), so the code works for
 * this one free item and never for a later one. Unlike the card token it never shows the card.
 */
export async function rewardToken(secret: string, businessId: string, phoneKeyHex: string, redeemedBefore: number): Promise<string> {
  const count = Math.max(0, Math.min(0xffffff, Math.floor(redeemedBefore)));
  const key = Uint8Array.from(phoneKeyHex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
  const token = new Uint8Array(51);
  token.set(key, 0);
  token.set(await rewardMac(secret, businessId, phoneKeyHex, count), 32);
  token.set([count >> 16, (count >> 8) & 0xff, count & 0xff], 48);
  return base64url(token);
}

const rewardMac = async (secret: string, businessId: string, phoneKeyHex: string, count: number) =>
  new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(`reward\n${businessId}\n${phoneKeyHex}\n${count}`))).slice(0, 16);

/** The card key and free-item count a reward code carries, when it was signed for this business with this secret. */
export async function rewardTokenParts(secret: string, businessId: string, token: string): Promise<{ key: string; redeemedBefore: number } | null> {
  if (!/^[A-Za-z0-9_-]{68}$/.test(token)) return null;
  const bytes = Uint8Array.from(atob(token.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
  if (bytes.length !== 51) return null;
  const key = hex(bytes.slice(0, 32));
  const count = (bytes[48]! << 16) | (bytes[49]! << 8) | bytes[50]!;
  const expected = await rewardToken(secret, businessId, key, count);
  let difference = expected.length ^ token.length;
  for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ token.charCodeAt(index);
  return difference === 0 ? { key, redeemedBefore: count } : null;
}

/** A new cashier-mode cookie value and the hash stored for it. */
export async function newCounterToken(): Promise<{ token: string; tokenHash: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { token, tokenHash: await counterTokenHash(token) };
}

export async function counterTokenHash(token: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(token)));
}
