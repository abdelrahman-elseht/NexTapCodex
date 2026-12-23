// Owns Web Push cryptography checks; excludes endpoint HTTP behavior and D1 persistence.
import { describe, expect, it } from "vitest";
import { encryptPush, vapidAuthorization } from "../../workers/phase1-foundation/src/domain/pager-crypto";

const b64 = (data: Uint8Array) => btoa(String.fromCharCode(...data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (data: string) => Uint8Array.from(atob(data.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((data.length + 3) % 4)), (c) => c.charCodeAt(0));

describe("pager cryptography", () => {
  it("matches the RFC 8291 Appendix A encrypted body byte for byte", async () => {
    const receiverPrivate = "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94";
    const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    const senderPrivate = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
    const senderPublic = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    expect(receiverPrivate).toHaveLength(43);
    const senderPrivateKey = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: b64(unb64(senderPublic).slice(1, 33)), y: b64(unb64(senderPublic).slice(33, 65)), d: senderPrivate, ext: true }, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const senderPublicKey = await crypto.subtle.importKey("raw", unb64(senderPublic), { name: "ECDH", namedCurve: "P-256" }, true, []);
    const receiverPrivateKey = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: b64(unb64(receiverPublic).slice(1, 33)), y: b64(unb64(receiverPublic).slice(33, 65)), d: receiverPrivate, ext: true }, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: senderPublicKey }, receiverPrivateKey, 256));
    expect(b64(shared)).toBe("kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs");
    const ciphertext = await encryptPush(new TextEncoder().encode("When I grow up, I want to be a watermelon"), receiverPublic,
      "BTBZMqHH6r4Tts7J_aSIgg", { salt: unb64("DGv6ra1nlYgDCS1FRnbzlw"), ephemeralKeyPair: { privateKey: senderPrivateKey, publicKey: senderPublicKey } });
    const expected = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";
    expect(b64(ciphertext)).toBe(expected);
  });
  it("creates an ES256 VAPID JWT verifiable by its public key", async () => {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const point = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const publicKey = b64(point);
    const auth = await vapidAuthorization("https://push.example.test/device", publicKey, jwk.d!, "mailto:test@example.test", 1_800_000_000);
    const token = auth.match(/t=([^,]+)/)?.[1];
    expect(token).toBeDefined();
    const [head, body, signature] = token!.split(".");
    expect(JSON.parse(new TextDecoder().decode(unb64(body!))).aud).toBe("https://push.example.test");
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, unb64(signature!), new TextEncoder().encode(`${head}.${body}`))).toBe(true);
  });
});
