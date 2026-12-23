-- The profile content as the owner last published it (job 7 item 2). Publishes the owner did not ask for (a tier change,
-- sold out today, a schedule's start, end or cancel, weekly hours) republish this, not the draft, so unpublished edits stay
-- unpublished. Backfilled only for pages whose live version was made from the current draft revision; the others keep
-- NULL (their draft is used, as before) until the owner's next Publish.
ALTER TABLE page_sections ADD COLUMN published_content_json TEXT;
UPDATE page_sections SET published_content_json = content_json
WHERE section_kind = 'profile-view' AND page_id IN (
  SELECT p.id FROM business_pages p JOIN page_publications pp ON pp.id = p.published_publication_id
  WHERE json_extract(pp.snapshot_json, '$.draftRevision') = p.draft_revision
);
