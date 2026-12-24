// Owns the sealing of a waiting order's kept contents (owner, Dec 24): the whole order as its push carries it, uncut, sealed
// for that order's own row, so staff whose alert never arrived still get the items. It runs inside the order book. The key is
// derived (HKDF) from the pager's private push key, a Worker secret, together with a random key of the clock hour; the page
// and order ids are bound to the ciphertext, and the row says which hour. The book keeps the random keys of the current and
// the previous hour in one meta row: the first order of a new hour overwrites it, so what was sealed two hours back can never
// be opened again, at no write per order (the nightly run drops old keys where no order came after). Excludes which rows
// hold the result (order-book-waiting.ts) and who may read it (order-waiting.ts). Neither the order nor a key is ever logged.
import type { OrderSql } from "./order-book-schema";
import { base64url, unb64 } from "./pager-crypto";

const HOUR_MS = 3_600_000;
/** AES-GCM's IV length. */
const IV = 12;
const encoder = new TextEncoder();
/** The meta row: the newest hour and its random key, and the hour before it when an order came in that one. */
type HourKeys = { h: number; k: string; ph?: number; pk?: string };

const usable = (secret: string | undefined): secret is string => typeof secret === "string" && secret.length >= 32;

/** One page's kept contents: seals and opens them, holding the hour's keys in memory between calls. */
export class KeptContents {
  private held: HourKeys | null = null;
  private material: Promise<CryptoKey> | null = null;
  private readonly derived = new Map<string, Promise<CryptoKey>>();

  constructor(private readonly sql: OrderSql, private readonly pageId: string, private readonly secret: string | undefined) {}

  /** The order's contents for its row (`<hour>.<sealed>`), or null (one log line) when they cannot be kept: the order goes on without them. */
  async seal(orderId: string, push: Uint8Array | null | undefined, now: number): Promise<string | null> {
    if (!push) return null;
    try {
      if (!usable(this.secret)) { console.warn("order_contents_not_kept", "no_secret"); return null; }
      const keys = await this.current(now);
      const iv = crypto.getRandomValues(new Uint8Array(IV));
      const cipher = new Uint8Array(await crypto.subtle.encrypt(this.bound(orderId, iv), await this.keyFor(this.secret, keys.k), push as unknown as BufferSource));
      const sealed = new Uint8Array(IV + cipher.length);
      sealed.set(iv);
      sealed.set(cipher, IV);
      return `${keys.h}.${base64url(sealed)}`;
    } catch (error) {
      console.warn("order_contents_not_kept", error instanceof Error ? error.name : "unknown");
      return null;
    }
  }

  /** The push's JSON again, or null: its hour's key is gone, or it is not what was sealed for this page's order. */
  async open(orderId: string, sealed: string): Promise<Record<string, unknown> | null> {
    if (!usable(this.secret)) return null;
    try {
      const [hour, body = ""] = sealed.split(".");
      const keyOfHour = () => this.held?.h === Number(hour) ? this.held.k : this.held?.ph === Number(hour) ? this.held.pk : undefined;
      if (!keyOfHour()) this.held = await this.read();
      const hourKey = keyOfHour();
      if (!hourKey) return null;
      const bytes = unb64(body);
      const plain = await crypto.subtle.decrypt(this.bound(orderId, bytes.slice(0, IV)), await this.keyFor(this.secret, hourKey), bytes.slice(IV));
      return JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  /** The nightly run's share: keys of hours before the previous one go. One write at most, none when there is none. */
  async dropOldKeys(now: number): Promise<void> {
    const oldest = Math.floor(now / HOUR_MS) - 1;
    const keys = await this.read();
    if (!keys) return;
    if (keys.h < oldest) await this.sql.run("DELETE FROM order_book_meta WHERE name=?", this.name);
    else if (keys.ph !== undefined && keys.ph < oldest) await this.sql.run("UPDATE order_book_meta SET value=json_remove(value,'$.ph','$.pk') WHERE name=?", this.name);
    else return;
    this.forget();
  }

  private get name() { return `keys:${this.pageId}`; }

  private async read(): Promise<HourKeys | null> {
    const value = (await this.sql.all<{ value: string }>("SELECT value FROM order_book_meta WHERE name=?", this.name))[0]?.value;
    return value ? JSON.parse(value) as HourKeys : null;
  }

  private forget() { this.held = null; this.derived.clear(); }

  /** The keys to seal with: this hour's, made by the hour's first order. A clock that went back keeps the newest. */
  private async current(now: number): Promise<HourKeys> {
    const hour = Math.floor(now / HOUR_MS);
    let keys = this.held ?? await this.read();
    if (!keys || keys.h < hour) {
      const fresh = JSON.stringify({ h: hour, k: base64url(crypto.getRandomValues(new Uint8Array(32))) });
      // One statement, so two first orders of an hour (D1 has no object to queue them) end with one key. The stored key stays
      // as the previous one only when it is the hour just before; anything older goes.
      await this.sql.run(`INSERT INTO order_book_meta (name,value) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=CASE WHEN json_extract(order_book_meta.value,'$.h')=?
          THEN json_set(excluded.value,'$.ph',json_extract(order_book_meta.value,'$.h'),'$.pk',json_extract(order_book_meta.value,'$.k')) ELSE excluded.value END
        WHERE json_extract(order_book_meta.value,'$.h')<?`, this.name, fresh, hour - 1, hour);
      this.forget();
      keys = (await this.read())!;
    }
    this.held = keys;
    return keys;
  }

  private keyFor(secret: string, hourKey: string): Promise<CryptoKey> {
    let key = this.derived.get(hourKey);
    if (!key) {
      this.material ??= crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
      key = this.material.then((material) => crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: unb64(hourKey) as unknown as BufferSource,
        info: encoder.encode("nextap order contents v2") }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]));
      this.derived.set(hourKey, key);
    }
    return key;
  }

  private bound(orderId: string, iv: Uint8Array) {
    return { name: "AES-GCM", iv: iv as unknown as BufferSource, additionalData: encoder.encode(`${this.pageId}\n${orderId}`) };
  }
}
