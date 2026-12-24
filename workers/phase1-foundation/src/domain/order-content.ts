// Owns the sealing of a waiting order's kept contents (owner, Dec 24): the whole order as its push carries it, uncut,
// encrypted for that order's own row, so staff whose alert never arrived still get the items. The key is derived from the
// pager's private push key, which every Worker that takes an order or rings staff already has, under its own label; the page
// and order ids are bound to the ciphertext, so it opens nowhere else. Excludes where it is stored and for how long
// (order-book-waiting.ts) and who may read it (order-waiting.ts). Neither the order nor the key is ever logged.
import { base64url, unb64 } from "./pager-crypto";
import { formatPagerPayload, type PagerMessage } from "./pager-push";

export type SealEnv = { VAPID_PRIVATE_KEY?: string | undefined };

const encoder = new TextEncoder();
/** AES-GCM's IV length. */
const IV = 12;
const keys = new Map<string, Promise<CryptoKey>>();
function keyFrom(secret: string): Promise<CryptoKey> {
  let key = keys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]).then((material) => crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: encoder.encode("nextap order contents v1") }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]));
    keys.set(secret, key);
  }
  return key;
}
const usable = (secret: string | undefined): secret is string => typeof secret === "string" && secret.length >= 32;
const boundTo = (pageId: string, orderId: string) => encoder.encode(`${pageId}\n${orderId}`);

/** The order's contents for its row, or null (one log line) when they cannot be kept: the order goes on without them. */
export async function sealOrder(env: SealEnv, pageId: string, orderId: string, message: PagerMessage): Promise<string | null> {
  const secret = env.VAPID_PRIVATE_KEY;
  try {
    if (!usable(secret)) { console.warn("order_contents_not_kept", "no_secret"); return null; }
    const iv = crypto.getRandomValues(new Uint8Array(IV));
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: boundTo(pageId, orderId) }, await keyFrom(secret),
      formatPagerPayload(message, Infinity) as unknown as BufferSource));
    const sealed = new Uint8Array(IV + cipher.length);
    sealed.set(iv);
    sealed.set(cipher, IV);
    return base64url(sealed);
  } catch (error) {
    console.warn("order_contents_not_kept", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

/** The push's JSON again, or null for anything that is not what this Worker sealed for this page's order. */
export async function openOrder(env: SealEnv, pageId: string, orderId: string, sealed: string): Promise<Record<string, unknown> | null> {
  if (!usable(env.VAPID_PRIVATE_KEY)) return null;
  try {
    const bytes = unb64(sealed);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, IV), additionalData: boundTo(pageId, orderId) }, await keyFrom(env.VAPID_PRIVATE_KEY), bytes.slice(IV));
    return JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>;
  } catch {
    return null;
  }
}
