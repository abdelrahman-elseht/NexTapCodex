import type { Env } from "./index";
import { loadStaffIdentity } from "./admin";

type AccessClaims = { sub?: string; aud?: string | string[]; iss?: string; exp?: number; nbf?: number; email?: string };
export type OwnerAccessIdentity = { issuer: string; subject: string; email: string };
export type OwnerAccessEnvironment = { ACCESS_TEAM_DOMAIN: string; ACCESS_AUD: string };
type JwkSet = { keys?: JsonWebKey[] };
const CLOCK_TOLERANCE_SECONDS = 60;
const keyCache = new Map<string, { expiresAt: number; keys: Promise<JwkSet> }>();

function decodePart(value: string): ArrayBuffer {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer as ArrayBuffer;
}

async function getKeys(issuer: string): Promise<JwkSet> {
  const cached = keyCache.get(issuer);
  if (cached && cached.expiresAt > Date.now()) return cached.keys;
  const pending = fetch(`${issuer}/cdn-cgi/access/certs`).then(async (response) => {
    if (!response.ok) throw new Error("Access keys unavailable");
    const data = await response.json() as JwkSet;
    return data;
  });
  keyCache.set(issuer, { expiresAt: Date.now() + 5 * 60_000, keys: pending });
  try { return await pending; } catch (error) { keyCache.delete(issuer); throw error; }
}

async function resolveAccessClaims(
  request: Request,
  env: Pick<Env, "ACCESS_TEAM_DOMAIN">,
  audienceId: string,
): Promise<AccessClaims | null> {
  const token = request.headers.get("cf-access-jwt-assertion");
  const team = env.ACCESS_TEAM_DOMAIN?.replace(/\/$/, "");
  if (!token || !team || !audienceId) return null;
  const issuer = team.startsWith("https://") ? team : `https://${team}`;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(decodePart(parts[0]))) as { alg?: string; kid?: string };
    const claims = JSON.parse(new TextDecoder().decode(decodePart(parts[1]))) as AccessClaims;
    const now = Date.now() / 1000;
    if (header.alg !== "RS256" || !header.kid || claims.iss !== issuer || !claims.sub
      || typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || claims.exp <= now - CLOCK_TOLERANCE_SECONDS
      || claims.nbf !== undefined && (typeof claims.nbf !== "number" || !Number.isFinite(claims.nbf) || claims.nbf > now + CLOCK_TOLERANCE_SECONDS)) return null;
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audience.includes(audienceId)) return null;
    let jwkSet = await getKeys(issuer);
    let jwk = (jwkSet.keys ?? []).find((key) => (key as JsonWebKey & { kid?: string }).kid === header.kid && key.kty === "RSA");
    if (!jwk) {
      keyCache.delete(issuer);
      jwkSet = await getKeys(issuer);
      jwk = (jwkSet.keys ?? []).find((key) => (key as JsonWebKey & { kid?: string }).kid === header.kid && key.kty === "RSA");
    }
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decodePart(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))) return null;
    return claims;
  } catch { return null; }
}

export async function resolveAccessSubject(request: Request, env: Env): Promise<string | null> {
  const claims = await resolveAccessClaims(request, env, env.ACCESS_AUD);
  return claims?.sub ?? null;
}

export async function resolveAccessOwner(
  request: Request,
  env: OwnerAccessEnvironment,
): Promise<OwnerAccessIdentity | null> {
  const claims = await resolveAccessClaims(request, env, env.ACCESS_AUD);
  if (!claims?.iss || !claims.sub || typeof claims.email !== "string" || !claims.email.trim()) return null;
  return { issuer: claims.iss, subject: claims.sub, email: claims.email };
}

export async function resolveAccessStaff(request: Request, env: Env) {
  const subject = await resolveAccessSubject(request, env);
  return subject ? loadStaffIdentity(env.NEXTAP_DB, subject, env.APP_ENV) : null;
}
