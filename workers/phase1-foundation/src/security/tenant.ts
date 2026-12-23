import type { D1Database } from "@cloudflare/workers-types";

export async function pageBelongsToBusiness(db: D1Database, pageId: string, businessId: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS allowed FROM business_pages WHERE id = ? AND business_id = ? AND deleted_at IS NULL")
    .bind(pageId, businessId).first<{ allowed: number }>();
  return row?.allowed === 1;
}

export async function businessExists(db: D1Database, businessId: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS allowed FROM businesses WHERE id = ? AND status != 'deleted'")
    .bind(businessId).first<{ allowed: number }>();
  return row?.allowed === 1;
}
