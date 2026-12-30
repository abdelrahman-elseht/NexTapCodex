-- Public demo only (scripts/build-demo-hosted.mjs): gives the owner app's demo identity the seeded business, the same
-- rows the local demo adds when the staff app creates a business (provisionLocalBrowserOwner in src/index.ts), so the
-- owner app has a page to open straight after a deploy. Synthetic data only; safe to run more than once.
INSERT OR IGNORE INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at)
VALUES ('local-browser-owner','https://nextap.cloudflareaccess.com','local-browser-owner','owner@example.test','owner@example.test',1,'2026-12-12T00:00:00.000Z','2026-12-12T00:00:00.000Z');

INSERT OR IGNORE INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at)
SELECT 'local-browser-owner:biz-test-001','local-browser-owner','biz-test-001','owner',1,1,'2026-12-12T00:00:00.000Z','2026-12-12T00:00:00.000Z'
WHERE EXISTS (SELECT 1 FROM businesses WHERE id='biz-test-001');

INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at)
SELECT 'biz-test-001',1,1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM businesses WHERE id='biz-test-001')
ON CONFLICT(business_id) DO NOTHING;

-- The seeded business is a bare row (tests/fixtures/phase1-d1/seed.sql), so give it what a business and page made in the staff
-- app get (domain/pages.ts createBusiness and createPage): every owner module on its page, so pager, loyalty, catalog,
-- schedule, Wi-Fi leads and tracking open as the owner, plus the page's profile, contact and catalog rows.
-- Top plan (T3 with Pro) so catalog and cart are on; only while nobody changed the plan in the staff app, so a later choice stays.
UPDATE businesses SET plan_tier='T3',plan_pro=1 WHERE id='biz-test-001' AND plan_tier='T1'
  AND NOT EXISTS (SELECT 1 FROM audit_events WHERE business_id='biz-test-001' AND operation='business.plan_tier.change');

INSERT OR IGNORE INTO owner_business_grant_state(business_id,revision,updated_at)
SELECT 'biz-test-001',1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM businesses WHERE id='biz-test-001');

INSERT OR IGNORE INTO business_feature_entitlements(business_id,feature_id,revision,enabled,updated_at)
SELECT 'biz-test-001','wifi_leads',1,1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM businesses WHERE id='biz-test-001');

INSERT INTO page_sections(id,page_id,section_kind,position,enabled,content_json,revision,updated_at)
SELECT 'page-test-001:profile-view','page-test-001','profile-view',0,1,'{"businessName":"Northside Coffee"}',1,'2026-12-12T00:00:00.000Z'
WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001')
  AND NOT EXISTS (SELECT 1 FROM page_sections WHERE page_id='page-test-001' AND section_kind='profile-view');

INSERT OR IGNORE INTO page_contacts(page_id,draft_json,revision,updated_at)
SELECT 'page-test-001','{}',1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001');

INSERT OR IGNORE INTO page_catalogs(page_id,revision,updated_at)
SELECT 'page-test-001',1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001');

INSERT OR IGNORE INTO owner_page_assignment_state(page_id,revision,updated_at)
SELECT 'page-test-001',1,'2026-12-12T00:00:00.000Z' WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001');

INSERT OR IGNORE INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at)
SELECT 'page-test-001',m.module_id,1,1,'2026-12-12T00:00:00.000Z'
FROM (SELECT 'profile' AS module_id UNION ALL SELECT 'catalog' UNION ALL SELECT 'analytics' UNION ALL SELECT 'wifi_leads' UNION ALL SELECT 'schedule') m
WHERE EXISTS (SELECT 1 FROM business_pages WHERE id='page-test-001');

-- Loyalty stamps on, as the customer demo page shows them ("Collect 8 stamps, get a free coffee"), so orders with a
-- WhatsApp number come to the owner's order cards with a stamp button (every order type). No wait between two stamps of
-- one number, for testing. Kept once the owner saves the program on the Loyalty stamps screen.
INSERT OR IGNORE INTO loyalty_programs (business_id, enabled, stamps_needed, reward_en, reward_ar, cooldown_minutes, updated_at)
VALUES ('biz-test-001', 1, 8, 'A free coffee', 'قهوة مجانية', 0, '2026-12-12T00:00:00.000Z');

-- The owner app's preview and editor show the same Northside Coffee page the customer demo shows (owner, Dec 13: the editor
-- said "Synthetic Local Business"). The page's saved content becomes the demo profile (demo-fixtures.ts northsideDemoProfile,
-- without the parts other tables own: loyalty, offers, Wi-Fi), only while it still lacks it (anything the owner saved, such as order types, is kept on top), so later edits stay.
UPDATE businesses SET name='Northside Coffee' WHERE id='biz-test-001' AND name='Synthetic Local Business';
UPDATE business_pages SET title='Northside Coffee' WHERE id='page-test-001' AND title='Synthetic Profile';
UPDATE page_sections SET content_json=json_patch(json_patch('{"orderCharges":{"delivery":{"taxPercent":14,"deliveryFeeMinor":114},"onsite":{"taxPercent":14,"servicePercent":12},"pickup":{"taxPercent":14}},"language":"en","direction":"ltr","brandName":"Northside Coffee","businessName":"Northside Coffee","logo":{"src":"/profile-assets/site/assets/logo-photo.avif","srcLarge":"/profile-assets/site/assets/logo-photo-view.avif","alt":"Northside Coffee logo"},"cover":{"src":"/profile-assets/site/assets/morning-bun-cover.avif","alt":""},"location":"Queen Street West","openStatus":"Open now · until 5:00 PM","rating":"4.9","contact":{"phone":"+14165550148","whatsapp":"https://wa.me/14165550148","vcard":"/profile-assets/northside-contact.vcf"},"actions":{"directions":"https://maps.google.com/?q=Queen+Street+West","reviews":"https://www.google.com/search?q=Northside+Coffee+reviews","catalogHref":"/local/preview/catalog"},"update":{"label":"TODAY''S UPDATE","age":"15 MIN AGO","message":"Fresh pastries are out at 7:30 AM."},"services":[{"id":"thoughtful-brews","title":"Thoughtful brews","description":"Espresso, batch brew and rotating single origins.","points":["Espresso and batch brew","Rotating single origins","Brewed to order"],"price":"60.00 EGP","image":{"src":"/profile-assets/site/assets/espresso-bar-service.avif","alt":"","preview":"data:image/webp;base64,UklGRlIAAABXRUJQVlA4IEYAAADQAQCdASoQAAsAAsBMJYwCdAEURrzm0AD++cyWRiYOZpS+qwnewfuth0V/CfZH59daPfgbPLi+73WVrPXnyOzTKLThI9AA"}},{"id":"bring-the-bar","title":"Bring the bar","description":"Coffee and pastry service for your next gathering.","points":["Barista and espresso bar","Pastries from our bakery","Set up for up to 50 guests"],"price":"2500.00 EGP","image":{"src":"/profile-assets/site/assets/catering-service.avif","alt":"","preview":"data:image/webp;base64,UklGRkoAAABXRUJQVlA4ID4AAADQAQCdASoQAAsAAsBMJYwCdAD1e26gAAD+97LydIyvfktSU1yxibB3oCikgMN3cRe+x+5PXuAdws56fAAAAA=="}},{"id":"make-it-a-moment","title":"Make it a moment","description":"Book our sunny back room for a small event.","points":["Seats up to 20 guests","Coffee and pastry package","Booked in advance"],"price":"1200.00 EGP","image":{"src":"/profile-assets/site/assets/events-service.avif","alt":"","preview":"data:image/webp;base64,UklGRlQAAABXRUJQVlA4IEgAAACwAQCdASoQAAsAAsBMJQBOgCFRDQEAAP7vipe65bLG+TNP1qqXEn7ZBx54s8RfkmJkRT5o77YJYXKiOvgHWozrK260biZD2AA="}}],"testimonials":[{"quote":"The best flat white on the west side. And the cardamom bun is dangerous.","author":"MAYA R.","rating":"5.0","note":"Regular since 2022"},{"quote":"A lovely place to start the day. The team remembers your order.","author":"JAMES T.","rating":"5.0","note":"Neighbourhood regular"},{"quote":"Warm, calm, and always a very good cup.","author":"LENA K.","rating":"5.0","note":"Visited last week"}],"about":{"heading":"About Northside","body":"Northside is a neighbourhood cafe and bakery on Queen Street West.\n\nWe serve coffee from local roasters and bake pastries in-house."},"gallery":[{"src":"/profile-assets/site/assets/the-bar-gallery.avif","alt":"The Bar","extras":[{"src":"/profile-assets/site/assets/espresso-bar-gallery.avif","alt":"Coffee at the bar","preview":"data:image/webp;base64,UklGRkoAAABXRUJQVlA4ID4AAADwAQCdASoQAAkAAsBMJYwCdAEfSzxf4cAA/vk/PVDeomU8CbH4e0qnwnCe7OT3tKzvJvFkIdRSuyuNmhtgAA=="},{"src":"/profile-assets/site/assets/pour-over-gallery.avif","alt":"Pour over","preview":"data:image/webp;base64,UklGRlYAAABXRUJQVlA4IEoAAADwAQCdASoQAAkAAsBMJQBOgCF56OXKI0AA/vpt8Ai4v+bqs8fpAs4I0UtZVsOlL8HEef2AG/wZTmONsU22LWZg8WQ5w7q8UAAAAA=="},{"src":"/profile-assets/site/assets/flat-white-gallery.avif","alt":"Flat white","preview":"data:image/webp;base64,UklGRloAAABXRUJQVlA4IE4AAADwAQCdASoQAAkAAsBMJQBOgCH9lRRzUAAA/q3i6ZeM/2L+X60E9W7LWhTRUe4ck72LMV/9maNrojnUDKqhHtce786OchYmVc6thcyAAAA="},{"src":"/profile-assets/site/assets/events-gallery.avif","alt":"An evening at Northside","preview":"data:image/webp;base64,UklGRk4AAABXRUJQVlA4IEIAAADwAQCdASoQAAkAAsBMJYwCdAEfSnq6UAAA/vNTuClzXEIfzV7FdyL8HFg9MDqFaX3kI1qUk+NLtbeERc/9aO0AAAA="},{"src":"/profile-assets/site/assets/focaccia-gallery.avif","alt":"Breakfast","preview":"data:image/webp;base64,UklGRnAAAABXRUJQVlA4IGQAAACQAQCdASoQAAkAAsBMJbACdAB/ivgA/C1xR7IuR+aNE+Z2p7ALaT7fUe+G9nEwsXu2TrFDXh1vveTgLm7Xdh28rTAcZKZzAsozfxMmCPEKaVJGP2qXOz4AD3aCuiJav+hoAAAA"},{"src":"/profile-assets/site/assets/latte-art-gallery.avif","alt":"Our coffee","preview":"data:image/webp;base64,UklGRmwAAABXRUJQVlA4IGAAAADwAQCdASoQAAkAAsBMJZACdAD7A7EEGZgA/vb+Z8A799GpQd4i4i6W8Dd89DvWq40zHyt3S/y5iF2QGJZgsQkNCWBYgN3c00EBmcURKepmPoHxtqESey4Gd+5LJoOCwAA="},{"src":"/profile-assets/site/assets/pistachio-cloud-gallery.avif","alt":"Cold drinks","preview":"data:image/webp;base64,UklGRmoAAABXRUJQVlA4IF4AAAAQAgCdASoQAAkAAsBMJbACdLoAAr2nAa/gAP53meHli222nFvEEpAJm8DqQwBlUO3Kyi4RaGf1N+pAUNIEYTxIIwEKj+5JCs0hAOSWF3L5upaJoO62sHGGCT3kAAAA"},{"src":"/profile-assets/site/assets/croissant-gallery.avif","alt":"Weekend offer","preview":"data:image/webp;base64,UklGRn4AAABXRUJQVlA4IHIAAACQAgCdASoQAAkAAsBMJbACdLoAEJSZYqIDi9xtQAD+rZ5b+BZnrK1KXrWk2AYomebCioIHmOZJFu7LbUOXQnf/Cc5Bw94ioi7VHX0LdrprunLPrsIG2Ufg+MfINr9FvTgTOTVad8tl4+EnE6/3NcIAAAA="}],"preview":"data:image/webp;base64,UklGRk4AAABXRUJQVlA4IEIAAADQAQCdASoQAAkAAsBMJQBOgCB9mqDgAAD+NHrVnPFuNtjepsoyzbXfiP98mrgNtNetNjSTbAFmtGgesQda67HGAAA="},{"src":"/profile-assets/site/assets/morning-bun-gallery.avif","alt":"Queen Street West","extras":[{"src":"/profile-assets/site/assets/catering-gallery.avif","alt":"Catering","preview":"data:image/webp;base64,UklGRkQAAABXRUJQVlA4IDgAAADQAQCdASoQAAkAAsBMJYwCdAED+/8tgAD++RrOl014ZoxrTLedLCDrouqmGPm18TXiT6Zc2gAAAA=="},{"src":"/profile-assets/site/assets/the-bar-gallery.avif","alt":"The Bar","preview":"data:image/webp;base64,UklGRk4AAABXRUJQVlA4IEIAAADQAQCdASoQAAkAAsBMJQBOgCB9mqDgAAD+NHrVnPFuNtjepsoyzbXfiP98mrgNtNetNjSTbAFmtGgesQda67HGAAA="}],"preview":"data:image/webp;base64,UklGRkwAAABXRUJQVlA4IEAAAACwAQCdASoQAAkAAsBMJYwCdACqwrcAAP7mS44UGqmpnYcRMq7Kda7DN30FI1YoXgFJhdlx1QqcCJDk8VnHGgAA"},{"src":"/profile-assets/site/assets/events-gallery.avif","alt":"Events","extras":[{"src":"/profile-assets/site/assets/flat-white-gallery.avif","alt":"Flat white","preview":"data:image/webp;base64,UklGRloAAABXRUJQVlA4IE4AAADwAQCdASoQAAkAAsBMJQBOgCH9lRRzUAAA/q3i6ZeM/2L+X60E9W7LWhTRUe4ck72LMV/9maNrojnUDKqhHtce786OchYmVc6thcyAAAA="},{"src":"/profile-assets/site/assets/pour-over-gallery.avif","alt":"Pour over","preview":"data:image/webp;base64,UklGRlYAAABXRUJQVlA4IEoAAADwAQCdASoQAAkAAsBMJQBOgCF56OXKI0AA/vpt8Ai4v+bqs8fpAs4I0UtZVsOlL8HEef2AG/wZTmONsU22LWZg8WQ5w7q8UAAAAA=="},{"src":"/profile-assets/site/assets/iced-caramel-gallery.avif","alt":"Seasonal offer","preview":"data:image/webp;base64,UklGRmwAAABXRUJQVlA4IGAAAACwAQCdASoQAAkAAsBMJbACdADO5+RIAP70qWSPCTt+2vs1SvF/e9QjOB4I/Fke47+aW45ktGmDQRUBEd0cseNwRLen3XEIqdmS/a14UbQEtSdvc0Eta9KIFNqWByg/gAA="},{"src":"/profile-assets/site/assets/catering-gallery.avif","alt":"Catering","preview":"data:image/webp;base64,UklGRkQAAABXRUJQVlA4IDgAAADQAQCdASoQAAkAAsBMJYwCdAED+/8tgAD++RrOl014ZoxrTLedLCDrouqmGPm18TXiT6Zc2gAAAA=="}],"preview":"data:image/webp;base64,UklGRk4AAABXRUJQVlA4IEIAAADwAQCdASoQAAkAAsBMJYwCdAEfSnq6UAAA/vNTuClzXEIfzV7FdyL8HFg9MDqFaX3kI1qUk+NLtbeERc/9aO0AAAA="}],"socialLinks":[{"label":"Instagram","href":"https://www.instagram.com/northside/","icon":"/profile-assets/site/assets/icon-instagram.svg","handle":"@northside"},{"label":"TikTok","href":"https://www.tiktok.com/@northsidecoffee","icon":"/profile-assets/site/assets/icon-tiktok.svg","handle":"@northsidecoffee"},{"label":"Facebook","href":"https://www.facebook.com/northsidecoffee","icon":"/profile-assets/site/assets/icon-facebook.svg","handle":"Northside Coffee"}],"openingWeek":{"timezone":"America/Toronto","intervals":[{"weekday":0,"startMinute":480,"endMinute":960,"allDay":false},{"weekday":1,"startMinute":420,"endMinute":1080,"allDay":false},{"weekday":2,"startMinute":420,"endMinute":1080,"allDay":false},{"weekday":3,"startMinute":420,"endMinute":1080,"allDay":false},{"weekday":4,"startMinute":420,"endMinute":1080,"allDay":false},{"weekday":5,"startMinute":420,"endMinute":1080,"allDay":false},{"weekday":6,"startMinute":480,"endMinute":1020,"allDay":false}]},"openingHours":[{"day":"MON — FRI","hours":"7:00 AM — 6:00 PM"},{"day":"SATURDAY","hours":"8:00 AM — 5:00 PM"},{"day":"SUNDAY","hours":"8:00 AM — 4:00 PM"}],"branches":[{"name":"Queen Street West","address":"1148 Queen St W","directionsHref":"https://maps.google.com/?q=1148+Queen+Street+West+Toronto","image":{"src":"/profile-assets/site/assets/espresso-bar-service.avif","alt":""}},{"name":"Kensington Market","address":"31 Baldwin Street","directionsHref":"https://maps.google.com/?q=31+Baldwin+Street+Toronto","tapTo":"link","linkHref":"https://www.instagram.com/northside/","image":{"src":"/profile-assets/site/assets/catering-service.avif","alt":""}},{"name":"The Junction","address":"2705 Dundas St W","directionsHref":"https://maps.google.com/?q=2705+Dundas+Street+West+Toronto","image":{"src":"/profile-assets/site/assets/events-service.avif","alt":""}}],"faqs":[{"question":"Do you have plant-based milk?","answer":"Yes. Oat and almond milk are always available."},{"question":"Can I book a table?","answer":"Walk-ins are welcome. Call us for groups of six or more."},{"question":"Are dogs welcome?","answer":"Friendly dogs are welcome on the patio."},{"question":"Are you open on Sundays?","answer":"Yes. Sundays from 8:00 AM to 4:00 PM."},{"question":"How can I pay?","answer":"We accept InstaPay and Vodafone Cash."}],"payments":[{"src":"/profile-assets/site/assets/icon-instapay.svg","alt":"InstaPay"},{"src":"/profile-assets/site/assets/icon-vodafone.svg","alt":"Vodafone Cash"}],"footerLogo":{"src":"/profile-assets/site/assets/logo.svg","alt":"NexTap"},"vodafoneCash":{"number":"01004060919"}}', content_json), '{"businessName":"Northside Coffee"}')
WHERE page_id='page-test-001' AND section_kind='profile-view'
  AND json_extract(content_json,'$.businessName') IN ('Synthetic Local Business','Northside Coffee') AND json_extract(content_json,'$.brandName') IS NULL;

-- Staff for the staff app (owner, Dec 13: a cashier of its own, and two waiters, each with their own tables). Demo PINs:
-- Manager 1111, Cashier 2222, Waiter Ali 3333 (tables 1-5), Waiter Sara 4444 (tables 6-10). Hashes as domain/loyalty-keys.ts
-- hashPin makes them (PBKDF2-SHA256, 20,000 rounds, the salt's text as its bytes). Added once; the owner's changes stay.
INSERT OR IGNORE INTO counter_cashiers (id, business_id, name, role, pin_salt, pin_hash, tables, created_at, updated_at) VALUES
('staff-demo-manager','biz-test-001','Manager','manager','a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1','3e0a1df246994152c0303e48c0946c347961fd7331c9f5ecd90b55c3e2aa30a1',NULL,'2026-12-13T00:00:00.000Z','2026-12-13T00:00:00.000Z'),
('staff-demo-cashier','biz-test-001','Cashier','cashier','b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2','689999eb31fd8dbc1af326a7c3a367c7ba1cc5c304a82d3a280d89f5f797d93a',NULL,'2026-12-13T00:00:00.000Z','2026-12-13T00:00:00.000Z'),
('staff-demo-waiter-a','biz-test-001','Waiter Ali','cashier','c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3','309d89191c30f3049e69719cd082c333e73c7cb499727874ae73eda6afff4bb7','1-5','2026-12-13T00:00:00.000Z','2026-12-13T00:00:00.000Z'),
('staff-demo-waiter-b','biz-test-001','Waiter Sara','cashier','d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4','9c0593a79d534eb44db86e28e8ea805a33db5a39755a336e722acf2e748aa1b0','6-10','2026-12-13T00:00:00.000Z','2026-12-13T00:00:00.000Z');

-- The demo menu in the owner app (Dec 14): the customer demo's items (site-data-fixture.ts, combos left out) and its
-- categories, so the owner's offer builder has items to pick; only while the page has no items, so the owner's own menu stays.
-- Demo prices are minor units (475 is 4.75 EGP), as on the customer demo.
WITH c(id,page_id,title_json,position) AS (VALUES
('demo-cat-coffee','page-test-001','{"en":"Coffee","ar":"قهوة"}',0),
('demo-cat-cold','page-test-001','{"en":"Cold drinks","ar":"مشروبات باردة"}',1),
('demo-cat-bakery','page-test-001','{"en":"Bakery","ar":"المخبوزات"}',2),
('demo-cat-breakfast','page-test-001','{"en":"Breakfast","ar":"الإفطار"}',3),
('demo-cat-beans','page-test-001','{"en":"Beans","ar":"حبوب القهوة"}',4))
INSERT OR IGNORE INTO catalog_categories(id,page_id,title_json,position) SELECT * FROM c
WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id='page-test-001')
  AND NOT EXISTS (SELECT 1 FROM catalog_products WHERE page_id='page-test-001')
  AND NOT EXISTS (SELECT 1 FROM catalog_categories WHERE page_id='page-test-001');

WITH p(id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position) AS (VALUES
('cappuccino','page-test-001','demo-cappuccino','{"en":"House cappuccino","ar":"كابتشينو المنزل"}','[]',475,1,1,0),
('honey-oat-latte','page-test-001','demo-honey-oat-latte','{"en":"Honey oat latte","ar":"لاتيه الشوفان بالعسل"}','[]',580,1,1,1),
('flat-white','page-test-001','demo-flat-white','{"en":"Northside Flat White","ar":"فلات وايت نورثسايد"}','[]',550,1,1,2),
('pour-over','page-test-001','demo-pour-over','{"en":"Single-Origin Pour-over","ar":"بور أوفر أحادي المصدر"}','[]',600,1,1,3),
('iced-caramel-latte','page-test-001','demo-iced-caramel-latte','{"en":"Iced caramel latte","ar":"لاتيه كراميل مثلج"}','[]',675,1,1,4),
('pistachio-cloud','page-test-001','demo-pistachio-cloud','{"en":"Pistachio cloud","ar":"سحابة الفستق"}','[]',590,1,1,5),
('cold-brew','page-test-001','demo-cold-brew','{"en":"Cold brew","ar":"قهوة مُخمّرة باردة"}','[]',450,1,1,6),
('iced-matcha','page-test-001','demo-iced-matcha','{"en":"Iced matcha","ar":"ماتشا مثلجة"}','[]',520,1,1,7),
('butter-croissant','page-test-001','demo-butter-croissant','{"en":"Butter croissant","ar":"كرواسون بالزبدة"}','[]',450,1,1,8),
('market-focaccia','page-test-001','demo-market-focaccia','{"en":"Market focaccia","ar":"فوكاشيا السوق"}','[]',850,1,1,9),
('cardamom-bun','page-test-001','demo-cardamom-bun','{"en":"Cardamom Morning Bun","ar":"بن الهال الصباحي"}','[]',425,1,1,10),
('avocado-toast','page-test-001','demo-avocado-toast','{"en":"Avocado toast","ar":"توست الأفوكادو"}','[]',1000,1,1,11),
('halloumi-eggs','page-test-001','demo-halloumi-eggs','{"en":"Eggs and halloumi","ar":"بيض وجبنة حلومي"}','[]',1600,1,1,12),
('ethiopia-beans','page-test-001','demo-ethiopia-beans','{"en":"Ethiopia Yirgacheffe","ar":"إثيوبيا يرغاتشيفي"}','[]',2250,1,1,13),
('house-blend','page-test-001','demo-house-blend','{"en":"House blend 500 g","ar":"خلطة المنزل 500 غ"}','[]',3000,1,1,14))
INSERT OR IGNORE INTO catalog_products(id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position) SELECT * FROM p
WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id='page-test-001')
  AND NOT EXISTS (SELECT 1 FROM catalog_products WHERE page_id='page-test-001');

WITH l(product_id,category_id,page_id,position) AS (VALUES
('cappuccino','demo-cat-coffee','page-test-001',0),
('honey-oat-latte','demo-cat-coffee','page-test-001',0),
('flat-white','demo-cat-coffee','page-test-001',0),
('pour-over','demo-cat-coffee','page-test-001',0),
('iced-caramel-latte','demo-cat-cold','page-test-001',0),
('pistachio-cloud','demo-cat-cold','page-test-001',0),
('cold-brew','demo-cat-cold','page-test-001',0),
('iced-matcha','demo-cat-cold','page-test-001',0),
('butter-croissant','demo-cat-bakery','page-test-001',0),
('market-focaccia','demo-cat-bakery','page-test-001',0),
('cardamom-bun','demo-cat-bakery','page-test-001',0),
('avocado-toast','demo-cat-breakfast','page-test-001',0),
('halloumi-eggs','demo-cat-breakfast','page-test-001',0),
('ethiopia-beans','demo-cat-beans','page-test-001',0),
('house-blend','demo-cat-beans','page-test-001',0))
INSERT OR IGNORE INTO catalog_product_categories(product_id,category_id,page_id,position) SELECT * FROM l
WHERE EXISTS (SELECT 1 FROM catalog_products WHERE id=l.product_id AND page_id='page-test-001')
  AND EXISTS (SELECT 1 FROM catalog_categories WHERE id=l.category_id AND page_id='page-test-001');

-- The 15 sample checkout offers (demo-order-deals.ts, kept equal by tests/unit/demo-order-deals.test.ts), one of each shape
-- the owner's offer builder makes, while the page has none; an owner who deletes every offer gets them back on the next push.
UPDATE page_sections SET content_json=json_set(content_json,'$.orderDeals',json('[{"id":"fd-over","kind":"free_delivery","on":true,"minSubtotalMinor":2000},{"id":"fd-weekend","kind":"free_delivery","on":true,"days":[5,6],"name":"Weekend free delivery"},{"id":"b2g1-hot","kind":"buy_get","on":true,"productIds":["cappuccino","honey-oat-latte","flat-white","pour-over"],"buy":2,"get":1},{"id":"bogo-croissant","kind":"buy_get","on":true,"productIds":["butter-croissant"],"buy":1,"get":1,"days":[1]},{"id":"b3g2-cold","kind":"buy_get","on":true,"productIds":["iced-caramel-latte","pistachio-cloud","cold-brew","iced-matcha"],"buy":3,"get":2,"minSubtotalMinor":2500},{"id":"coffee-bun","kind":"buy_get","on":true,"productIds":["cappuccino","honey-oat-latte","flat-white"],"freeIds":["cardamom-bun"],"buy":1,"get":1,"name":"Free bun with any coffee"},{"id":"beans-half","kind":"buy_get","on":true,"productIds":["ethiopia-beans","house-blend"],"buy":1,"get":1,"pct":50,"name":"Second bag half price"},{"id":"bakery-am","kind":"buy_get","on":true,"productIds":["butter-croissant","market-focaccia","cardamom-bun"],"buy":0,"get":0,"pct":20,"hours":[420,600],"name":"Morning bakery 20% off"},{"id":"happy-hour","kind":"order_off","on":true,"pct":20,"hours":[900,1020],"name":"Happy hour"},{"id":"spend-30","kind":"order_off","on":true,"pct":10,"minSubtotalMinor":3000,"name":"10% off over 30 EGP"},{"id":"spend-50","kind":"order_off","on":true,"amountMinor":500,"minSubtotalMinor":5000,"name":"5 EGP off over 50 EGP"},{"id":"pickup-10","kind":"order_off","on":true,"pct":10,"modes":["pickup"],"name":"Pickup 10% off"},{"id":"gift-bun","kind":"buy_get","on":true,"productIds":["cardamom-bun"],"buy":0,"get":1,"minSubtotalMinor":4000,"name":"Free bun over 40 EGP"},{"id":"breakfast","kind":"buy_get","on":true,"productIds":["avocado-toast","halloumi-eggs"],"buy":0,"get":0,"pct":15,"modes":["dine_in"],"days":[0,1,2,3,4],"hours":[480,720],"name":"Weekday breakfast 15% off"},{"id":"family-fri","kind":"order_off","on":true,"amountMinor":1000,"minSubtotalMinor":8000,"days":[5],"from":"2026-12-01","to":"2027-12-31","name":"Friday family: 10 EGP off"}]'))
WHERE page_id='page-test-001' AND section_kind='profile-view' AND json_type(content_json,'$.orderDeals') IS NULL;
