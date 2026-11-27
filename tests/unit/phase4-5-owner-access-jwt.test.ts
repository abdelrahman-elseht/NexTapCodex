import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../../workers/phase1-foundation/src/index";
import { resolveAccessOwner, resolveAccessStaff } from "../../workers/phase1-foundation/src/access-jwt";

const encode = (value: string | ArrayBuffer): string => {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};

async function createTokenFixture(team: string, audience: string, kid: string) {
  const keys = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const publicJwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const issuer = `https://${team}`;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ keys: [{ ...publicJwk, kid, alg: "RS256", use: "sig" }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })));
  const env = {
    ACCESS_TEAM_DOMAIN: team,
    ACCESS_AUD: audience,
    NEXTAP_DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) },
  } as unknown as Env;
  const tokenFor = async (claims: Record<string, unknown> = {}) => {
    const head = encode(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
    const body = encode(JSON.stringify({
      iss: issuer,
      sub: "access|owner-1",
      aud: audience,
      exp: Math.floor(Date.now() / 1000) + 60,
      email: "owner@example.test",
      ...claims,
    }));
    const input = `${head}.${body}`;
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(input));
    return `${input}.${encode(signature)}`;
  };

  return { env, issuer, tokenFor };
}

const requestFor = (assertion: string) => new Request("https://owner.test/", { headers: { "cf-access-jwt-assertion": assertion } });

describe("owner Access JWT verification", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("isolates the owner audience from staff while returning the Access email identity", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-19T00:00:00.000Z"));
    const audience = "owner-app-aud";
    const { env, issuer, tokenFor } = await createTokenFixture("owner-team.example.test", audience, "owner-key");

    const token = await tokenFor();
    expect(await resolveAccessOwner(requestFor(token), env)).toEqual({
      issuer,
      subject: "access|owner-1",
      email: "owner@example.test",
    });
    expect(await resolveAccessStaff(requestFor(token), env)).toBeNull();
    expect(await resolveAccessOwner(requestFor(await tokenFor({ aud: "another-owner-aud" })), env)).toBeNull();
  });

  it("rejects owner tokens with invalid signature, issuer, audience, or time claims", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-19T00:00:00.000Z"));
    const audience = "isolated-owner-aud";
    const { env, tokenFor } = await createTokenFixture("isolated-owner-team.example.test", audience, "isolated-key");

    expect(await resolveAccessOwner(requestFor(await tokenFor({ iss: "https://other-team.example.test" })), env)).toBeNull();
    expect(await resolveAccessOwner(requestFor(await tokenFor({ aud: "another-owner-aud" })), env)).toBeNull();
    expect(await resolveAccessOwner(requestFor(await tokenFor({ exp: Math.floor(Date.now() / 1000) - 120 })), env)).toBeNull();
    expect(await resolveAccessOwner(requestFor(await tokenFor({ nbf: Math.floor(Date.now() / 1000) + 120 })), env)).toBeNull();

    const valid = await tokenFor({});
    const [head, body, signature] = valid.split(".");
    const tamperedSignature = new Uint8Array((await crypto.subtle.digest("SHA-256", new TextEncoder().encode(signature))).slice(0, 16));
    expect(await resolveAccessOwner(requestFor(`${head}.${body}.${encode(tamperedSignature.buffer)}`), env)).toBeNull();
  });

  it("fails closed when the owner audience binding or a usable email claim is missing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-19T00:00:00.000Z"));
    const audience = "configured-owner-aud";
    const { env, tokenFor } = await createTokenFixture("owner-config.example.test", audience, "config-key");

    expect(await resolveAccessOwner(requestFor(await tokenFor()), { ...env, ACCESS_AUD: "" })).toBeNull();
    expect(await resolveAccessOwner(requestFor(await tokenFor({ email: undefined })), env)).toBeNull();
    expect(await resolveAccessOwner(requestFor(await tokenFor({ email: "" })), env)).toBeNull();
    expect(await resolveAccessOwner(requestFor(await tokenFor({ email: 42 })), env)).toBeNull();
  });
});
