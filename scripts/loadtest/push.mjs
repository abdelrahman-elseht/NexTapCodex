// Web Push on the receiving side (RFC 8291, aes128gcm), as a browser does it, so that a push counts only when it arrived
// and can be read. Also the subscription key pairs the seed writes.
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";

const b64u = (bytes) => Buffer.from(bytes).toString("base64url");

/** From 32 bytes of key and 16 of auth, when every driver must arrive at the same subscription on its own. */
export function newSubscription(key, auth = randomBytes(16)) {
  const ecdh = createECDH("prime256v1");
  if (key) ecdh.setPrivateKey(key); else ecdh.generateKeys();
  return { p256dh: b64u(ecdh.getPublicKey()), privateKey: b64u(key ?? ecdh.getPrivateKey()), auth: b64u(auth.subarray(0, 16)) };
}

export function receiver(sub) {
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(Buffer.from(sub.privateKey, "base64url"));
  const publicKey = ecdh.getPublicKey(), auth = Buffer.from(sub.auth, "base64url");
  return (body) => {
    const salt = body.subarray(0, 16), idLength = body[20] ?? 0;
    const sender = body.subarray(21, 21 + idLength), cipher = body.subarray(21 + idLength);
    const info = Buffer.concat([Buffer.from("WebPush: info\0"), publicKey, sender]);
    const prk = Buffer.from(hkdfSync("sha256", ecdh.computeSecret(sender), auth, info, 32));
    const key = Buffer.from(hkdfSync("sha256", prk, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
    const nonce = Buffer.from(hkdfSync("sha256", prk, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
    const decipher = createDecipheriv("aes-128-gcm", key, nonce);
    decipher.setAuthTag(cipher.subarray(cipher.length - 16));
    const plain = Buffer.concat([decipher.update(cipher.subarray(0, cipher.length - 16)), decipher.final()]);
    let end = plain.length - 1;
    while (end > 0 && plain[end] === 0) end--;
    return JSON.parse(plain.subarray(0, end).toString("utf8"));
  };
}
