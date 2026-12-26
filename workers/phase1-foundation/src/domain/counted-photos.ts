// Owns the list of one page's photos that count toward its plan's image limit, each with every place that uses it
// (GET /media?counted, the owner's "See which photos to remove"). The set is the limit's own (COUNTED_IMAGE_SQL), so the
// list and the number agree. Read only when the owner asks; nothing here writes or deletes.
import type { D1Database } from "@cloudflare/workers-types";
import { COUNTED_IMAGE_SQL } from "./entitlements";

export interface CountedPhotoUse {
  /** `catalog:<product>`, `catalog:category:<category>`, `section:<kind>:<path>` or `offer:<schedule>:<photo>`. */
  key: string;
  /** The product's or category's title (JSON by language). */
  title: string | null;
  /** 1 when this is the product's own photo, not one of its extra or choice photos. */
  main: number;
}

export interface CountedPhoto {
  id: string;
  contentType: string | null;
  uses: CountedPhotoUse[];
}

export async function countedPagePhotos(db: D1Database, businessId: string, pageId: string): Promise<CountedPhoto[]> {
  const rows = await db.prepare(`SELECT r.media_asset_id AS id, m.content_type AS contentType,
      json_group_array(json_object('key', r.reference_key, 'title', COALESCE(p.title_json, c.title_json), 'main', p.image_asset_id IS r.media_asset_id)) AS uses
    FROM page_media_references r
    JOIN business_pages bp ON bp.id=r.page_id AND bp.business_id=?
    LEFT JOIN media_assets m ON m.id=r.media_asset_id
    LEFT JOIN catalog_products p ON r.reference_key LIKE 'catalog:%' AND p.id=substr(r.reference_key,9) AND p.page_id=r.page_id
    LEFT JOIN catalog_categories c ON r.reference_key LIKE 'catalog:category:%' AND c.id=substr(r.reference_key,18) AND c.page_id=r.page_id
    WHERE r.page_id=? AND r.${COUNTED_IMAGE_SQL}
    GROUP BY r.media_asset_id
    ORDER BY MIN(COALESCE(p.position, c.position, 0)), r.media_asset_id`)
    .bind(businessId, pageId).all<{ id: string; contentType: string | null; uses: string }>();
  return (rows.results ?? []).map((row) => ({ id: row.id, contentType: row.contentType, uses: JSON.parse(row.uses) as CountedPhotoUse[] }));
}
