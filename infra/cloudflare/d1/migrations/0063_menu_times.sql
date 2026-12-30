-- Menu times (owner, 2026-12-30): breakfast, lunch and dinner as named times of a menu, and what each section and item follows.
-- page_catalogs.menu_times_json: the menu's times (domain/menu-times.ts MenuTime[]), NULL when it has none.
-- catalog_categories.times_json: the ids a section follows, NULL for all day.
-- catalog_products.times_json: the ids an item follows, [] for all day, NULL for the same as its section.
-- They are the draft: guests see them after Publish, from the published snapshot, like prices.
ALTER TABLE page_catalogs ADD COLUMN menu_times_json TEXT CHECK (menu_times_json IS NULL OR length(CAST(menu_times_json AS BLOB)) <= 16384);
ALTER TABLE catalog_categories ADD COLUMN times_json TEXT CHECK (times_json IS NULL OR length(CAST(times_json AS BLOB)) <= 1024);
ALTER TABLE catalog_products ADD COLUMN times_json TEXT CHECK (times_json IS NULL OR length(CAST(times_json AS BLOB)) <= 1024);
