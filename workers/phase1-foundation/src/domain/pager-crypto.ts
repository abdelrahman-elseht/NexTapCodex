// Owns Web Push aes128gcm encryption and VAPID signing; excludes subscription storage and HTTP delivery.
const encoder = new TextEncoder();
const source = (bytes: Uint8Array): BufferSource => bytes as unknown as BufferSource;
const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64 = (value: string): Uint8Array => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4)), (c) => c.charCodeAt(0));
const concat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
async function hkdf(secret: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", source(secret), "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: source(salt), info: source(info) }, key, length * 8));
}
export async function encryptPush(plaintext: Uint8Array, p256dh: string, auth: string, options: { salt?: Uint8Array; ephemeralKeyPair?: CryptoKeyPair } = {}): Promise<Uint8Array> {
  const receiverRaw = unb64(p256dh);
  const receiver = await crypto.subtle.importKey("raw", source(receiverRaw), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const pair = options.ephemeralKeyPair ?? await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: receiver }, pair.privateKey, 256));
  const authSecret = unb64(auth);
  const prk = await hkdf(shared, authSecret, concat(encoder.encode("WebPush: info\0"), receiverRaw, new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))), 32);
  const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const key = await hkdf(prk, salt, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(prk, salt, encoder.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", source(key), "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: source(nonce) }, aes, source(concat(plaintext, Uint8Array.of(2)))));
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const header = concat(salt, Uint8Array.of(0, 0, 16, 0, pub.length), pub);
  new DataView(header.buffer).setUint32(16, 4096);
  return concat(header, cipher);
}
const jwtCache = new Map<string, { token: string; exp: number }>();
const signingKeys = new Map<string, Promise<CryptoKey>>();
export async function vapidAuthorization(endpoint: string, publicKey: string, privateKey: string, subject: string, now = Math.floor(Date.now() / 1000)): Promise<string> {
  const origin = new URL(endpoint).origin;
  let cached = jwtCache.get(origin);
  if (!cached || cached.exp <= now + 3600) {
    let key = signingKeys.get(privateKey);
    if (!key) { key = crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: b64(unb64(publicKey).slice(1, 33)), y: b64(unb64(publicKey).slice(33, 65)), d: privateKey, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]); signingKeys.set(privateKey, key); }
    const exp = now + 12 * 3600;
    const head = b64(encoder.encode('{"typ":"JWT","alg":"ES256"}'));
    const body = b64(encoder.encode(JSON.stringify({ aud: origin, exp, sub: subject })));
    const data = `${head}.${body}`;
    const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await key, source(encoder.encode(data))));
    cached = { token: `${data}.${b64(signature)}`, exp }; jwtCache.set(origin, cached);
  }
  return `vapid t=${cached.token}, k=${publicKey}`;
}
export const base64url = b64;
