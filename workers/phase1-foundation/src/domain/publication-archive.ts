// Owns the cold copy of an old publication's snapshot. Every publish and sold-out change keeps the whole menu in
// page_publications.snapshot_json, and only the live one is ever read, so the older ones are most of what fills D1. The hourly
// cron (scheduled-work.ts) moves them, compressed, to the private bucket and leaves a short marker with the copy's key, SHA-256
// and size. Nothing is lost: a rollback (publication-rollback.ts) puts the snapshot back in the same batch as its pointer.
// The live publication and the newest KEEP_WHOLE of each page are never moved. Excludes the page's HTML, menu and manifest files.
import type { D1Database, D1PreparedStatement, R2Bucket } from "@cloudflare/workers-types";
import { sha256Hex } from "./digests";
import { DomainError } from "./errors";
import { gunzipText, gzipText } from "./gzip-text";
import { verifyR2Object } from "./operations";

/** The newest versions of each page that stay whole in D1. */
export const KEEP_WHOLE = 3;
/** Moved by one hourly run: three calls each, well inside a run's subrequests. */
export const ARCHIVE_PER_RUN = 100;
/** A marker is far shorter than this and a real snapshot far longer. */
const MARKER_MAX = 400;

type Marker = { archived: string; sha256: string; byteLength: number };
type ArchiveEnv = { DB: D1Database; PRIVATE_MEDIA: R2Bucket };

/** `a` is not the live publication of its page. */
const NOT_LIVE = "NOT EXISTS (SELECT 1 FROM business_pages live WHERE live.published_publication_id=page_publications.id)";
/** For a statement that makes a publication live: its snapshot must be whole. */
export const SNAPSHOT_WHOLE = "json_extract(snapshot_json,'$.archived') IS NULL";

export async function archiveOldSnapshots(env: ArchiveEnv, limit = ARCHIVE_PER_RUN): Promise<number> {
  const due = await env.DB.prepare(`SELECT a.id,a.business_id AS businessId FROM business_pages p JOIN page_publications a ON a.page_id=p.id
    WHERE a.version<=p.publication_version-? AND a.id IS NOT p.published_publication_id AND octet_length(a.snapshot_json)>? LIMIT ?`)
    .bind(KEEP_WHOLE, MARKER_MAX, limit).all<{ id: string; businessId: string }>();
  let moved = 0;
  for (const { id, businessId } of due.results ?? []) {
    const row = await env.DB.prepare("SELECT snapshot_json AS json FROM page_publications WHERE id=?").bind(id).first<{ json: string }>();
    if (!row) continue;
    const bytes = await gzipText(row.json), sha256 = await sha256Hex(bytes);
    const marker: Marker = { archived: `private/${businessId}/publication-snapshots/${id}.json.gz`, sha256, byteLength: bytes.byteLength };
    await env.PRIVATE_MEDIA.put(marker.archived, bytes, { httpMetadata: { contentType: "application/gzip" }, customMetadata: { sha256 } });
    // the row lets go of its snapshot only once the stored copy reads back whole
    if (!(await verifyR2Object(env.PRIVATE_MEDIA, marker.archived, marker)).matches) throw new Error("publication_snapshot_copy_failed");
    moved += (await env.DB.prepare(`UPDATE page_publications SET snapshot_json=? WHERE id=? AND ${NOT_LIVE}`)
      .bind(JSON.stringify(marker), id).run()).meta.changes ?? 0;
  }
  return moved;
}

/** The statement that puts an archived snapshot back, or null when the publication still has its own. */
export async function restoreSnapshot(env: ArchiveEnv, publicationId: string): Promise<D1PreparedStatement | null> {
  const row = await env.DB.prepare(`SELECT snapshot_json AS json FROM page_publications WHERE id=? AND octet_length(snapshot_json)<=?`)
    .bind(publicationId, MARKER_MAX).first<{ json: string }>();
  const marker = row ? JSON.parse(row.json) as Partial<Marker> : null;
  if (!marker?.archived) return null;
  return env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id=?").bind(await readArchivedSnapshot(env, row!.json), publicationId);
}

/** The whole snapshot a marker (snapshot_json of an archived publication) stands for. */
export async function readArchivedSnapshot(env: Pick<ArchiveEnv, "PRIVATE_MEDIA">, markerJson: string): Promise<string> {
  const marker = JSON.parse(markerJson) as Marker;
  const object = await env.PRIVATE_MEDIA.get(marker.archived);
  const bytes = object && new Uint8Array(await object.arrayBuffer());
  if (!bytes || await sha256Hex(bytes) !== marker.sha256) throw new DomainError("publication_artifact_integrity_failed", 502);
  return gunzipText(bytes);
}
