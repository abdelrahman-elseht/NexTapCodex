-- The line under the optional WhatsApp number at checkout (owner-approved 2026-12-12). The owner picks it on the Loyalty screen:
-- phone_line_mode 'default' builds it from the program ("Collect 8 stamps, get a free coffee"), 'custom' shows phone_line_en and
-- phone_line_ar (up to 80 characters each), 'off' shows none. The published page carries the resulting text, not these columns.
ALTER TABLE loyalty_programs ADD COLUMN phone_line_mode TEXT NOT NULL DEFAULT 'default' CHECK (phone_line_mode IN ('default','custom','off'));
ALTER TABLE loyalty_programs ADD COLUMN phone_line_en TEXT NOT NULL DEFAULT '' CHECK (length(phone_line_en) <= 80);
ALTER TABLE loyalty_programs ADD COLUMN phone_line_ar TEXT NOT NULL DEFAULT '' CHECK (length(phone_line_ar) <= 80);
