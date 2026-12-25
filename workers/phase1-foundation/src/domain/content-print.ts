// Owns a short print of a saved content, so a save sent as the owner's page closes can name the earlier save it follows
// without carrying it (domain/drafts.ts, apps/owner/screens/live-editor/saves-on-way.ts). Both sides print the same JSON.
// Not a security check: it only tells this phone's own save from another phone's.
export function contentPrint(content: unknown): string {
  const text = JSON.stringify(content) ?? "";
  let low = 0x811c9dc5, high = 0xc9dc5118;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    low = Math.imul(low ^ code, 0x01000193);
    high = Math.imul(high ^ code, 0x85ebca6b);
  }
  return `${(low >>> 0).toString(36)}.${(high >>> 0).toString(36)}.${text.length.toString(36)}`;
}
