-- Group stamp claims move onto the order's own row (cost review 2026-12-14). loyalty_group_claims cost 5 written rows per
-- group guest (insert with its key index, the stamp mark, and the cleanup's delete with its key index). The guests' keyed
-- phone hashes, last 3 digits and optional first names now travel in pager_order_guard.group_members, a JSON list of
-- [seq, phone key, last 3, first name] written by the order insert itself, so a group order writes no extra row, the
-- stamp tap writes one, and the order's own cleanup takes them. The column is not indexed. Open claims are copied over;
-- stamped or closed ones are dropped with the table.
ALTER TABLE pager_order_guard ADD COLUMN group_members TEXT CHECK (group_members IS NULL OR json_valid(group_members));
UPDATE pager_order_guard SET group_members = (SELECT json_group_array(json_array(c.seq, c.phone_key, c.phone_last3, c.first_name))
  FROM (SELECT seq, phone_key, phone_last3, first_name FROM loyalty_group_claims WHERE order_id = pager_order_guard.id AND stamped_at IS NULL ORDER BY seq) c)
  WHERE id IN (SELECT order_id FROM loyalty_group_claims WHERE stamped_at IS NULL);
DROP TABLE loyalty_group_claims;
