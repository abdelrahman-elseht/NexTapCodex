// Owns the check of a Telegram Mini App's launch data (`initData`) by the bot-token method, as Telegram documents it
// ("Validating data received via the Mini App", core.telegram.org/bots/webapps): who opened the page, or nothing.
// The signed text is every received field but `hash`, so the newer `signature` field stays in it (only Telegram's other,
// Ed25519 method leaves it out). Pure: no database, no log. Excludes what that person may see (report-page.ts).

export const INIT_DATA_MAX_BYTES = 4_096;
export const INIT_DATA_MAX_AGE_MS = 60 * 60_000;
/** How far Telegram's clock may be ahead of ours; anything later is the future. */
const CLOCK_SKEW_MS = 30_000;

const encoder = new TextEncoder();
const hmacKey = (raw: Uint8Array | ArrayBuffer, usage: "sign" | "verify") => crypto.subtle.importKey("raw", raw as ArrayBuffer, { name: "HMAC", hash: "SHA-256" }, false, [usage]);

/** The fields, or null when a field is there twice or could be read in two ways: the signed text is lines of `key=value`,
 *  so a key with "=" or a value with a line feed would let signed fields be cut elsewhere. */
function fieldsOf(initData: string): Map<string, string> | null {
  const fields = new Map<string, string>();
  for (const [key, value] of new URLSearchParams(initData)) {
    if (!/^[A-Za-z0-9_]{1,64}$/.test(key) || value.includes("\n") || fields.has(key)) return null;
    fields.set(key, value);
  }
  return fields;
}

function userIdOf(text: string | undefined): string | null {
  try {
    const id = (JSON.parse(text ?? "") as { id?: unknown } | null)?.id;
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? String(id) : null;
  } catch { return null; }
}

/** The Telegram user id Telegram signed for this bot within the last hour; null for anything else. */
export async function checkInitData(initData: string, botToken: string, now: Date): Promise<string | null> {
  if (!botToken || !initData || initData.length > INIT_DATA_MAX_BYTES || encoder.encode(initData).length > INIT_DATA_MAX_BYTES) return null;
  const fields = fieldsOf(initData), hash = fields?.get("hash");
  if (!fields || !hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  const signed = [...fields].filter(([key]) => key !== "hash").map(([key, value]) => `${key}=${value}`).sort().join("\n");
  const secret = await crypto.subtle.sign("HMAC", await hmacKey(encoder.encode("WebAppData"), "sign"), encoder.encode(botToken));
  // the platform's own verify compares in constant time
  const given = Uint8Array.from(hash.match(/../g)!, (pair) => parseInt(pair, 16));
  if (!await crypto.subtle.verify("HMAC", await hmacKey(secret, "verify"), given, encoder.encode(signed))) return null;
  const opened = fields.get("auth_date") ?? "";
  if (!/^\d{1,12}$/.test(opened)) return null;
  const age = now.getTime() - Number(opened) * 1_000;
  return age > INIT_DATA_MAX_AGE_MS || age < -CLOCK_SKEW_MS ? null : userIdOf(fields.get("user"));
}
