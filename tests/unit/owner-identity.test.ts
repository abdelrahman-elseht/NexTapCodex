import { describe, expect, it } from "vitest";
import { generateKeyPair, SignJWT } from "jose";
import { canonicalOwnerEmail, verifyOwnerIdentityToken } from "../../workers/phase1-foundation/src/security/identity";

describe("owner identity assertion boundary", () => {
  it("canonicalizes only the email domain and rejects malformed addresses", () => {
    expect(canonicalOwnerEmail("First.Last+tag@EXAMPLE.COM")).toBe("First.Last+tag@example.com");
    expect(canonicalOwnerEmail("first.last+tag@example.com")).not.toBe("First.Last+tag@example.com");
    expect(canonicalOwnerEmail(" first@example.com")).toBeNull();
    expect(canonicalOwnerEmail("first@@example.com")).toBeNull();
    expect(canonicalOwnerEmail("first..last@example.com")).toBeNull();
    expect(canonicalOwnerEmail("first@-example.com")).toBeNull();
    expect(canonicalOwnerEmail("first@example..com")).toBeNull();
    expect(canonicalOwnerEmail("first@example")).toBeNull();
  });

  it("preserves signed issuer, subject, and email while verifying signature, audience, and issuer", async () => {
    const issuer = "https://owner.cloudflareaccess.com";
    const audience = "owner-app-audience";
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const assertion = await new SignJWT({ email: "Owner+tag@EXAMPLE.COM" })
      .setProtectedHeader({ alg: "RS256" }).setIssuer(issuer).setAudience(audience)
      .setSubject("provider-subject-72").setIssuedAt().setExpirationTime("5m").sign(privateKey);
    const keySet = async () => publicKey;

    await expect(verifyOwnerIdentityToken(assertion, { issuer, audience, keySet })).resolves.toEqual({
      issuer,
      subject: "provider-subject-72",
      email: "Owner+tag@EXAMPLE.COM",
      emailKey: "Owner+tag@example.com",
    });
    await expect(verifyOwnerIdentityToken(assertion, { issuer, audience: "different-app", keySet })).resolves.toBeNull();
    await expect(verifyOwnerIdentityToken(assertion, { issuer: "https://other.cloudflareaccess.com", audience, keySet })).resolves.toBeNull();
    await expect(verifyOwnerIdentityToken(assertion, {
      issuer: "http://owner.cloudflareaccess.com", audience, keySet,
    })).resolves.toBeNull();
  });
});
