import { afterEach, describe, expect, it, vi } from "vitest";

import ownerWorker from "../../workers/owner-service/src/index";

const encode = (value: string | ArrayBuffer): string => {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};

describe("owner Worker static assets", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("serves /owner/ without the deployed 307 self-redirect regression", async () => {
    const team = "owner-asset-test.example.test";
    const audience = "owner-asset-test-audience";
    const keyPair = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const publicKey = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ keys: [{ ...publicKey, kid: "owner-asset-test-key", kty: "RSA" }] }))));

    const header = encode(JSON.stringify({ alg: "RS256", kid: "owner-asset-test-key" }));
    const claims = encode(JSON.stringify({
      iss: `https://${team}`,
      sub: "staging-owner-subject",
      aud: audience,
      exp: Math.floor(Date.now() / 1000) + 60,
      email: "owner@example.test",
    }));
    const signedContent = `${header}.${claims}`;
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(signedContent));
    const assetPaths = [
      "/owner/",
      "/owner/app.js",
      "/owner/catalog.js",
      "/owner/styles.css",
      "/nextap_logo_vector.svg",
      "/fonts/alexandria-400.v1.woff2",
      "/fonts/alexandria-600.v1.woff2",
      "/fonts/alexandria-700.v1.woff2",
    ];
    const requestedPaths: string[] = [];
    const environment = {
      ACCESS_TEAM_DOMAIN: team,
      ACCESS_AUD: audience,
      ASSETS: {
        async fetch(request: Request) {
          requestedPaths.push(new URL(request.url).pathname);
          return new Response("owner asset", { status: 200 });
        },
      },
    } as never;

    for (const path of assetPaths) {
      const response = await ownerWorker.fetch(
        new Request(`https://owner.example${path}`, {
          headers: { "cf-access-jwt-assertion": `${signedContent}.${encode(signature)}` },
        }),
        environment,
      );

      expect(response.status, path).toBe(200);
      expect(await response.text(), path).toBe("owner asset");
      expect(response.headers.get("cache-control"), path).toContain("no-store");
    }

    expect(requestedPaths).toEqual(assetPaths);
  });
});
