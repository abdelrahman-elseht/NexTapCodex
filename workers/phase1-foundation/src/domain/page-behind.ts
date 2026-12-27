// Owns the one rule for "customers do not see this yet": what turns Publish on in "Your page" (owner-pages.ts) and the
// "Changes not published" line on Home (owner-home.ts). SQL conditions on a `business_pages` row named `p`.

/** Compared with what is live: the page content (a republish of the live content keeps the draft's revision, so the
 *  revision alone would miss it), the draft revision (address, business type, hidden sections), the brand (page style,
 *  palette), and the stamps program and visitor Wi-Fi form, which the page carries from its last publish. */
export const PAGE_BEHIND_SQL = `p.published_publication_id IS NULL
  OR EXISTS (SELECT 1 FROM page_sections s WHERE s.page_id=p.id AND s.section_kind='profile-view'
    AND s.published_content_json IS NOT NULL AND s.content_json!=s.published_content_json)
  OR EXISTS (SELECT 1 FROM page_publications pp WHERE pp.id=p.published_publication_id
    AND (COALESCE(json_extract(pp.snapshot_json,'$.draftRevision'),-1)!=p.draft_revision
      OR EXISTS (SELECT 1 FROM business_brand_settings b WHERE b.business_id=p.business_id
        AND b.revision!=COALESCE(json_extract(pp.snapshot_json,'$.brand.revision'),b.revision))))
  OR EXISTS (SELECT 1 FROM page_publications pp WHERE pp.id=p.published_publication_id
    AND (EXISTS (SELECT 1 FROM loyalty_programs l WHERE l.business_id=p.business_id AND l.updated_at>pp.created_at)
      OR EXISTS (SELECT 1 FROM wifi_forms f WHERE f.page_id=p.id AND f.updated_at>pp.created_at)))`;

/** The menu, apart because Home counts it only on a plan that has a menu. */
export const CATALOG_BEHIND_SQL = `EXISTS (SELECT 1 FROM page_catalogs c WHERE c.page_id=p.id AND c.revision!=c.published_revision
  AND EXISTS (SELECT 1 FROM catalog_products cp WHERE cp.page_id=c.page_id))`;
