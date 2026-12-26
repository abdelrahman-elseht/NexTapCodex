// Owns business-scoped staff inventory and manufacturing read models; excludes token disclosure and mutations.
import type { D1Database } from "@cloudflare/workers-types";
import type { CardState } from "./cards";

export interface StaffCardInventoryFilter {
  businessId: string;
  search: string;
  state?: CardState;
  pageId?: string;
  after?: string;
  limit: number;
}

export async function listStaffCards(db: D1Database, filter: StaffCardInventoryFilter) {
  const rows = await db.prepare(`SELECT c.id AS cardId,c.serial,c.state,c.assigned_page_id AS assignedPageId,
      p.title AS assignedPageTitle,c.revision,b.id AS batchId,b.batch_code AS batchCode,c.created_at AS createdAt
    FROM cards c JOIN card_batches b ON b.id=c.batch_id
    LEFT JOIN business_pages p ON p.id=c.assigned_page_id AND p.business_id=b.business_id AND p.deleted_at IS NULL
    WHERE b.business_id=? AND (?='' OR instr(lower(c.serial),lower(?))>0 OR instr(lower(b.batch_code),lower(?))>0
        OR instr(lower(substr(b.batch_code,7,8)||substr(c.serial,-5)),lower(?))>0)
      AND (? IS NULL OR c.state=?) AND (? IS NULL OR c.assigned_page_id=?) AND (? IS NULL OR c.serial>?)
    ORDER BY c.serial LIMIT ?`)
    .bind(filter.businessId, filter.search, filter.search, filter.search, filter.search,
      filter.state ?? null, filter.state ?? null, filter.pageId ?? null, filter.pageId ?? null,
      filter.after ?? null, filter.after ?? null, filter.limit + 1)
    .all<{ cardId: string; serial: string; state: CardState; assignedPageId: string | null;
      assignedPageTitle: string | null; revision: number; batchId: string; batchCode: string; createdAt: string }>();
  const page = rows.results ?? [];
  const hasMore = page.length > filter.limit;
  const cards = page.slice(0, filter.limit);
  return { cards, nextAfter: hasMore ? cards.at(-1)?.serial ?? null : null };
}

export async function listStaffManufacturingBatches(
  db: D1Database,
  input: { businessId: string; search: string; limit: number },
) {
  const rows = await db.prepare(`SELECT b.id AS batchId,b.batch_code AS batchCode,b.quantity,
      b.created_by AS createdBy,b.created_at AS createdAt,
      SUM(CASE WHEN c.state='inactive' THEN 1 ELSE 0 END) AS inactive,
      SUM(CASE WHEN c.state='active' THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN c.state='disabled' THEN 1 ELSE 0 END) AS disabled,
      SUM(CASE WHEN c.state='retired' THEN 1 ELSE 0 END) AS retired
    FROM card_batches b JOIN cards c ON c.batch_id=b.id
    WHERE b.business_id=? AND (?='' OR instr(lower(b.batch_code),lower(?))>0)
    GROUP BY b.id ORDER BY b.created_at DESC,b.id DESC LIMIT ?`)
    .bind(input.businessId, input.search, input.search, input.limit)
    .all<{ batchId: string; batchCode: string; quantity: number; createdBy: string; createdAt: string;
      inactive: number; active: number; disabled: number; retired: number }>();
  return (rows.results ?? []).map(({ inactive, active, disabled, retired, ...batch }) => ({
    ...batch, stateCounts: { inactive, active, disabled, retired },
  }));
}
