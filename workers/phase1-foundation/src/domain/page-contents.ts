// Owns changing one part of the page for someone who does not send the whole page (the bot): the same change goes into the owner's draft
// (through updateSection, so the owner app's validation and plan check apply) and into the live content, so a live republish shows it without
// publishing the owner's other draft edits. Excludes what changes (order-deal-edit.ts, opening-hours-edit.ts), permission and publishing.
import type { D1Database } from "@cloudflare/workers-types";
import { updateSection } from "./drafts";
import { DomainError } from "./errors";

export type PageScope = { businessId: string; pageId: string };
export type PageActor = PageScope & { actorId: string };
export type PageContent = Record<string, unknown>;
/** As stored, JSON. `live` is null for a page never published, or last published before that copy was kept: its draft is what shows. */
export type PageContents = { draft: string; live: string | null; revision: number };

export async function readContents(db: D1Database, scope: PageScope): Promise<PageContents> {
  const row = await db.prepare(`SELECT s.content_json AS draft, s.published_content_json AS live, p.draft_revision AS revision
    FROM page_sections s JOIN business_pages p ON p.id=s.page_id
    WHERE s.page_id=? AND p.business_id=? AND p.deleted_at IS NULL AND s.section_kind='profile-view'`)
    .bind(scope.pageId, scope.businessId).first<PageContents>();
  if (!row) throw new DomainError("page_not_found", 404);
  return row;
}

/** Both writes are fenced on what was read, so a save or Publish in between is never written over (revision_conflict). A side left out stays. */
export async function writeContents(db: D1Database, input: PageActor, page: PageContents, next: { draft?: PageContent | null; live?: PageContent | null }): Promise<void> {
  if (next.draft) await updateSection(db, { businessId: input.businessId, pageId: input.pageId, sectionKind: "profile-view", content: next.draft,
    expectedRevision: page.revision, actorId: input.actorId });
  if (!next.live) return;
  const written = await db.prepare(`UPDATE page_sections SET published_content_json=? WHERE page_id=? AND section_kind='profile-view' AND published_content_json=?`)
    .bind(JSON.stringify(next.live), input.pageId, page.live).run();
  if (written.meta.changes !== 1) throw new DomainError("revision_conflict", 409);
}
