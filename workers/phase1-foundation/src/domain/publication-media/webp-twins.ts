// Owns the WebP twins of published photos (owner decision 2026-12-18): finding each AVIF file's twin among a publication's
// media and the /media/<name> both files are served under. Excludes the twin's upload and checks (domain/media.ts) and the
// copy to the static host (derivatives.ts).
import type { D1Database } from "@cloudflare/workers-types";
import type { PublicationMediaRow } from "./index";

/** The name a file is served under at /media/<name>.<ext>: its own public id, or for a WebP twin its AVIF file's. */
export const publicStaticId = (asset: Pick<PublicationMediaRow, "publicId" | "twinOf">): string => asset.twinOf ?? asset.publicId;

/** The public id of a published file: its private id and its SHA-256. */
export const publicIdOf = (asset: { id: string; sha256: string }) => `media_${encodeURIComponent(asset.id)}_${asset.sha256}`;

/**
 * Adds the WebP twins of the AVIF files among rows (owner decision 2026-12-18) and marks those files webpTwin. A twin is the
 * private row whose source_asset_id is the AVIF file; it is copied with the photo and served next to it under the AVIF's
 * public id, so the page needs no second id. Files published before twins existed have none and stay AVIF only.
 */
export async function withWebpTwins(db: D1Database, businessId: string, rows: PublicationMediaRow[]): Promise<PublicationMediaRow[]> {
  const avif = rows.filter((row) => row.content_type === "image/avif" && !row.twinOf);
  if (!avif.length) return rows;
  const result = await db.prepare(`SELECT id, business_id, page_id, object_key, content_type, byte_length, sha256, width, height,
      source_asset_id AS sourceId FROM media_assets
    WHERE source_asset_id IN (SELECT value FROM json_each(?)) AND business_id = ? AND privacy = 'private'
      AND media_role IN ('original','draft') AND content_type = 'image/webp' AND deleted_at IS NULL ORDER BY created_at, id`)
    .bind(JSON.stringify(avif.map((row) => row.id)), businessId)
    .all<Omit<PublicationMediaRow, "publicId"> & { sourceId: string }>();
  const byId = new Map(avif.map((row) => [row.id, row]));
  const twins: PublicationMediaRow[] = [];
  for (const { sourceId, ...twin } of result.results ?? []) {
    const main = byId.get(sourceId);
    if (!main || main.webpTwin) continue; // the first twin of a file is its twin (storeWebpTwin)
    main.webpTwin = true;
    twins.push({ ...twin, publicId: publicIdOf(twin), twinOf: main.publicId });
  }
  return [...rows, ...twins];
}
