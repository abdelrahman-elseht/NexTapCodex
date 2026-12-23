-- Guest page template (docs/mockups/guest-templates; catalog in workers/phase1-foundation/src/domain/site-templates.ts).
-- site_template_id NULL means the classic page, exactly as before this migration; the domain validates ids against the
-- code catalog, so there is no CHECK list here. The owner picks a template once (owner_template_chosen_at, set by that
-- pick and never cleared by staff changes); staff can change it afterwards. While a non-classic template is set its
-- colours win and palette_id is kept but not applied.
ALTER TABLE business_brand_settings ADD COLUMN site_template_id TEXT;
ALTER TABLE business_brand_settings ADD COLUMN owner_template_chosen_at TEXT;
