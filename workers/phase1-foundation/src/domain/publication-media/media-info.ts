// Owns putting a private photo's facts (type, blurred preview, a logo's larger view) onto each photo reference in a profile. Pure and with
// no D1, so the owner app's in-browser preview (domain/preview-page.ts) gives the same answer as the Worker; re-exported by index.ts.
// Excludes reading those facts from D1 (index.ts previewMediaInfo).
import type { BusinessProfileViewModel } from "../../profile-ui/profile-view-model";

/** What the owner preview needs of one private photo: its type, its blurred preview and a logo's larger view file. */
export type PreviewMediaInfo = { type: "image/avif" | "image/webp"; preview?: string; large?: { id: string; type: "image/avif" | "image/webp" } };

/** Each photo reference the profile holds, with its type, blurred preview and larger view from `media` (a photo not in `media` is left as it is).
 *  Pure, so the owner app's in-browser preview gives the same answer as the Worker's (domain/preview-page.ts). */
export function applyMediaInfo(profile: BusinessProfileViewModel, media: Readonly<Record<string, PreviewMediaInfo>>): BusinessProfileViewModel {
  function mapValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(mapValue);
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    const info = typeof record.mediaAssetId === "string" && Object.prototype.hasOwnProperty.call(media, record.mediaAssetId) ? media[record.mediaAssetId] : undefined;
    if (info) {
      return { ...(Object.fromEntries(Object.entries(record).map(([key, child]) => [key, mapValue(child)]))), mediaContentType: info.type,
        ...(info.preview !== undefined ? { preview: info.preview } : {}),
        ...(info.large ? { mediaLargeAssetId: info.large.id, mediaLargeContentType: info.large.type } : {}) };
    }
    return Object.fromEntries(Object.entries(record).map(([key, child]) => [key, mapValue(child)]));
  }
  return mapValue(profile) as BusinessProfileViewModel;
}
