// Owns opaque invitation token generation and hashing; invitation persistence stays in invitations.ts.
export function randomInvitationToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function digestInvitationToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
