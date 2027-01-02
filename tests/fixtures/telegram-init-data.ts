// Launch data as Telegram signs it for a Mini App, built with Node's own crypto, so the Worker's check is not tested with itself.
import { createHmac } from "node:crypto";

const hmac = (key: string | Buffer, text: string) => createHmac("sha256", key).update(text).digest();

/** A query string signed for `token`. `signature` is in it and signed, as Telegram's bot-token method has it. */
export function signedInitData(token: string, input: { at: number; user?: string; fields?: Record<string, string> }): string {
  const fields: Record<string, string> = { query_id: "AAHdF6IQAAAAAN0XohDhrOrc", user: input.user ?? JSON.stringify({ id: 555, first_name: "مني & co", language_code: "ar" }),
    auth_date: String(Math.floor(input.at / 1_000)), signature: "made-up_ed25519-signature", ...input.fields };
  const text = Object.entries(fields).map(([key, value]) => `${key}=${value}`).sort().join("\n");
  return new URLSearchParams({ ...fields, hash: hmac(hmac("WebAppData", token), text).toString("hex") }).toString();
}
