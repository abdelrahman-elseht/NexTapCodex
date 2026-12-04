// Owns cryptographic hashes used for immutable artifacts; excludes storage and activation policy.
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const input = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  input.set(bytes);
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", input.buffer)),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
}
