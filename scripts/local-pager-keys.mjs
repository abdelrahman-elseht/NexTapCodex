// Owns local-only Web Push (VAPID) keys for the pager; excludes deployed secrets, which are set as Worker secrets.
// Creates a key pair in the repository's gitignored `.dev.vars` when none is there, so a fresh clone or codespace can
// connect pager devices and send test rings without manual setup. Existing values are never changed.
import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { webcrypto } from "node:crypto";

const b64url = (bytes) => Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** A new Web Push (VAPID) key pair: the public key as raw P-256 bytes and the private key as its JWK "d", both base64url,
 *  the shape the pager's sender (domain/pager-push.ts) and `web-push generate-vapid-keys` use. */
export async function pagerKeyPair() {
  const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicKey = b64url(new Uint8Array(await webcrypto.subtle.exportKey("raw", pair.publicKey)));
  const { d } = await webcrypto.subtle.exportKey("jwk", pair.privateKey);
  return { publicKey, privateKey: d };
}

export async function ensureLocalPagerKeys(root) {
  const file = resolve(root, ".dev.vars");
  const current = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (/^VAPID_PUBLIC_KEY=/m.test(current) && /^VAPID_PRIVATE_KEY=/m.test(current)) return false;
  const { publicKey, privateKey } = await pagerKeyPair();
  const lines = [`VAPID_PUBLIC_KEY=${publicKey}`, `VAPID_PRIVATE_KEY=${privateKey}`];
  if (!/^VAPID_SUBJECT=/m.test(current)) lines.push("VAPID_SUBJECT=mailto:pager-local@example.test");
  appendFileSync(file, `${current && !current.endsWith("\n") ? "\n" : ""}${lines.join("\n")}\n`);
  console.log("Created local pager push keys in .dev.vars (local only, never committed).");
  return true;
}
