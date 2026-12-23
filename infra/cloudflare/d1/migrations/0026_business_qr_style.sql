-- The look of a business's profile QR (owner Share, print and download), set by NexTap staff: dot gradient, centre logo
-- (NexTap N, the business logo, or none), its size step and shape. JSON read by domain/qr-style.ts; NULL is the default,
-- the Wi-Fi QR's gold look. One nullable column on the existing row: no new row, index or write per view.
ALTER TABLE business_brand_settings ADD COLUMN qr_style_json TEXT;
