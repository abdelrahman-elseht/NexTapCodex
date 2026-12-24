// Owns the demo data the pictures are taken from: the public demo's rows, plus one of each thing a lesson needs to find
// (product choices, an empty category, a bundle offer, a planned change, a photo nothing uses, a Wi-Fi sign-up, a team
// member, a waiting invitation, a phone in cashier mode, a guest card). Made-up names only, Arabic for the Arabic pictures.
import { createHash, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** The demo page's address as the pictures show it. */
export const SLUG = "northside-coffee";
const BUSINESS = "biz-test-001";
const PAGE = "page-test-001";
const PATH = `/owner/businesses/${BUSINESS}/pages/${PAGE}`;
/** The browser's clock is fixed at this day (browser.mjs); rows carry it, so dates in pictures never change. */
const AT = "2026-12-12T08:00:00.000Z";
const LATER = "2027-12-31T20:00:00.000Z";
/** The Worker only lists sign-ups of the last seven days by its own clock, so the sign-up is from yesterday there and the
 *  browser shows it as the day before its fixed today (browser.mjs). */
export const LEAD_DAY = { real: () => new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), shown: "2026-12-11" };
/** The public demo's data (infra/cloudflare/PUBLIC_DEMO.md). */
const SEEDS = ["tests/fixtures/phase1-d1/seed.sql", "tests/fixtures/public-demo/owner-link.sql"];
/** Local runs sign phone numbers with this key (domain/loyalty-keys.ts). */
const PHONE_KEY = "nextap-local-demo-loyalty-phone-key-not-for-production";
const GUEST = "01001234567";
const LOGO = "/profile-assets/site/assets/flat-white-gallery.avif";

/** Words of the demo that are data, not the app's own: each language's pictures show them in that language. */
const DATA = {
  en: {
    size: "Size", small: "Small", large: "Large", milk: "Milk", full: "Full fat", oat: "Oat", season: "Seasonal",
    offer: "Coffee and croissant", news: "Fresh bread every Friday morning", member: "Omar", invited: "mona@example.com", counter: "Front counter", device: "Waiter phone",
    guest: "Laila", staff: null, fields: ["Your name", "Phone number"], visitor: "Laila",
  },
  ar: {
    size: "الحجم", small: "صغير", large: "كبير", milk: "اللبن", full: "كامل الدسم", oat: "شوفان", season: "موسمي",
    offer: "قهوة وكرواسون", news: "عيش طازة كل جمعة الصبح", member: "عمر", invited: "mona@example.com", counter: "الكاونتر الأمامي", device: "موبايل الويتر",
    guest: "ليلى", staff: { "staff-demo-manager": "المدير", "staff-demo-cashier": "الكاشير", "staff-demo-waiter-a": "الويتر علي", "staff-demo-waiter-b": "الويتر منى" },
    fields: ["اسمك", "رقم الموبايل"], visitor: "ليلى",
  },
};

/** The guest page's own words, which the public demo has in English only: what the Arabic pictures' preview shows. */
const PAGE_AR = {
  language: "ar", direction: "rtl", location: "شارع الملكة", "update.label": "جديد النهارده", "update.age": "من ربع ساعة",
  "update.message": "المعجنات الطازة بتطلع الساعة ٧ ونص الصبح.",
  "about.heading": "عن المكان", "about.body": "كافيه ومخبز في الحي.\n\nبنقدم قهوة من محامص محلية وبنخبز عندنا.",
  "services[0].title": "قهوة على مزاجك", "services[0].description": "إسبريسو وقهوة مقطرة وأنواع متغيرة.",
  "services[1].title": "البار عندك", "services[1].description": "قهوة ومعجنات لمناسبتك الجاية.",
  "services[2].title": "خليها مناسبة", "services[2].description": "احجز القاعة الخلفية لمناسبة صغيرة.",
  "faqs[0].question": "فيه لبن نباتي؟", "faqs[0].answer": "أيوه، شوفان ولوز على طول.",
  "faqs[1].question": "ينفع أحجز ترابيزة؟", "faqs[1].answer": "تعالى في أي وقت، وكلمنا لو أكتر من ستة.",
  "faqs[2].question": "الكلاب مسموحة؟", "faqs[2].answer": "أيوه في القعدة الخارجية.",
  "faqs[3].question": "فاتحين يوم الأحد؟", "faqs[3].answer": "أيوه من ٨ الصبح لـ ٤ العصر.",
  "faqs[4].question": "أدفع إزاي؟", "faqs[4].answer": "إنستاباي وفودافون كاش.",
  "branches[0].name": "فرع شارع الملكة", "branches[1].name": "فرع السوق", "branches[2].name": "فرع المحطة",
  "openingHours[0].day": "الاثنين — الجمعة", "openingHours[1].day": "السبت", "openingHours[2].day": "الأحد",
};

const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
const json = (value) => quote(JSON.stringify(value));
const hex = (text) => createHash("sha256").update(text).digest("hex");

function extra(locale) {
  const words = DATA[locale];
  const data = DATA;
  const both = (key) => ({ en: data.en[key], ar: data.ar[key] });
  const options = [
    { id: "size", title: both("size"), values: [{ label: both("small") }, { label: both("large"), priceMinorDelta: 100 }] },
    { id: "milk", title: both("milk"), values: [{ label: both("full") }, { label: both("oat"), priceMinorDelta: 50 }] },
  ];
  const guest = createHmac("sha256", PHONE_KEY).update(`${BUSINESS}\n${GUEST}`).digest("hex");
  const fields = [{ name: "name", type: "text", required: true, label: words.fields[0] }, { name: "phone", type: "phone", required: true, label: words.fields[1] }];
  return [
    // The owner has finished setting up, so the app opens its screens and not the setup wizard.
    `INSERT OR IGNORE INTO owner_onboarding_progress(business_id,page_id,step,completed_at,updated_at) VALUES ('${BUSINESS}','${PAGE}','done',${quote(AT)},${quote(AT)});`,
    // The page style is chosen, as it is after setup, so the Pages preview has the screen (the style lesson says otherwise
    // to its own browser, plan.mjs).
    `INSERT OR IGNORE INTO business_brand_settings(business_id,revision,updated_at) VALUES ('${BUSINESS}',1,${quote(AT)});`,
    `UPDATE business_brand_settings SET owner_template_chosen_at=${quote(AT)} WHERE business_id='${BUSINESS}';`,
    `UPDATE business_pages SET slug='${SLUG}' WHERE id='${PAGE}';`,
    `UPDATE slug_registry SET slug='${SLUG}' WHERE page_id='${PAGE}';`,
    // The demo's Vodafone Cash number is a real one; a made-up number for the pictures (nobody should pay it).
    `UPDATE page_sections SET content_json=json_set(content_json,'$.vodafoneCash.number','${GUEST}') WHERE page_id='${PAGE}' AND section_kind='profile-view';`,
    // A cup of coffee as the logo, in place of the demo's photo of a person: no face in any picture.
    `UPDATE page_sections SET content_json=json_set(content_json,'$.logo.src','${LOGO}','$.logo.srcLarge','${LOGO}') WHERE page_id='${PAGE}' AND section_kind='profile-view';`,
    ...(locale === "ar" ? [
      `UPDATE business_pages SET language='ar' WHERE id='${PAGE}';`,
      `UPDATE page_sections SET content_json=json_set(content_json,${Object.entries(PAGE_AR).map(([path, value]) => `'$.${path}',${quote(value)}`).join(",")}) WHERE page_id='${PAGE}' AND section_kind='profile-view';`,
    ] : []),
    `UPDATE catalog_products SET options_json=${json(options)} WHERE id='cappuccino';`,
    `INSERT OR IGNORE INTO catalog_categories(id,page_id,title_json,position) VALUES ('demo-cat-season','${PAGE}',${json(both("season"))},5);`,
    ...Object.entries(words.staff ?? {}).map(([id, name]) => `UPDATE counter_cashiers SET name=${quote(name)} WHERE id='${id}';`),
    // A team member who accepted, and an invitation still waiting.
    `INSERT OR IGNORE INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at,display_name) VALUES ('help-member','https://nextap.cloudflareaccess.com','help-member','omar@example.com','omar@example.com',1,${quote(AT)},${quote(AT)},${quote(words.member)});`,
    `INSERT OR IGNORE INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at) VALUES ('help-member:${BUSINESS}','help-member','${BUSINESS}','staff',1,1,${quote(AT)},${quote(AT)});`,
    `INSERT OR IGNORE INTO owner_page_grants(membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('help-member:${BUSINESS}','${BUSINESS}','${PAGE}','page:read',1,1,${quote(AT)});`,
    `INSERT OR IGNORE INTO owner_invitations(token_digest,business_id,invited_email,invited_email_key,membership_kind,created_by,created_at,expires_at) VALUES ('${hex("help-invitation")}','${BUSINESS}',${quote(words.invited)},${quote(words.invited)},'staff','local-browser-owner',${quote(AT)},${quote(LATER)});`,
    `INSERT OR IGNORE INTO counter_locks(token_hash,id,business_id,page_id,identity_id,label,created_at) VALUES ('${hex("help-counter")}','help-counter-phone','${BUSINESS}','${PAGE}','local-browser-owner',${quote(words.counter)},${quote(AT)});`,
    `INSERT OR IGNORE INTO loyalty_cards(id,business_id,phone_key,phone_last3,first_name,stamps,rewards_redeemed,last_stamp_at,created_at,updated_at) VALUES ('help-card','${BUSINESS}','${guest}','${GUEST.slice(-3)}',${quote(words.guest)},5,0,${quote(AT)},${quote(AT)},${quote(AT)});`,
    // One waiter's phone rings, so the pager screen is not an empty list.
    `INSERT OR IGNORE INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at,label) VALUES ('help-waiter','${PAGE}','https://push.example/help-waiter','help','help',${quote(AT)},${quote(AT)},${quote(words.device)});`,
    // Guest Wi-Fi asks for two details and has one sign-up.
    `INSERT OR IGNORE INTO wifi_forms(id,page_id,revision,enabled,retention_days,fields_json,updated_at) VALUES ('help-wifi-form','${PAGE}',1,1,7,${json(fields)},${quote(AT)});`,
    `INSERT OR IGNORE INTO page_feature_assignments(page_id,feature_id,assigned,updated_at) VALUES ('${PAGE}','wifi_leads',1,${quote(AT)});`,
    `INSERT OR IGNORE INTO wifi_leads(id,page_id,form_id,idempotency_key,values_json,created_at,expires_at) VALUES ('help-lead','${PAGE}','help-wifi-form','help-lead',${json({ name: words.visitor, phone: GUEST })},${quote(`${LEAD_DAY.real()}T09:30:00.000Z`)},${quote(LATER)});`,
  ].join("\n");
}

/** The SQL the database starts with, in order. */
export async function seedSql(root, locale) {
  return [...await Promise.all(SEEDS.map((file) => readFile(join(root, file), "utf8"))), extra(locale)];
}

/** What is made by asking the running app, as the owner: a bundle offer, a planned announcement, the first publish and a
 *  spare photo. */
export async function seedApi(root, origin, locale) {
  // The revision headers the app sends (apps/owner/api.ts): their starting values, then what the Worker answers.
  const fences = Object.fromEntries(["grant", "service", "assignment", "module", "page-publish-module", "schedule-page-publish-module", "wifi-form-module"]
    .map((name) => [`x-owner-${name}-revision`, "1"]));
  fences["x-owner-page-grant-revision"] = "0";
  const call = async (method, path, body, type = "application/json") => {
    const response = await fetch(`${origin}${PATH}${path}`, { method, headers: { ...fences, origin, accept: "application/json", "content-type": type },
      body: type === "application/json" ? (body === undefined ? undefined : JSON.stringify(body)) : body });
    for (const [name, value] of response.headers) if (/^x-owner-.*-revision$/.test(name)) fences[name] = value;
    const text = await response.text();
    if (!response.ok) throw new Error(`help-shots: demo data ${method} ${path} answered ${response.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  };
  const schedule = async (id, kind, startsAtUtc, endsAtUtc, draft, more = {}) => {
    const saved = await call("PUT", `/schedules/${id}`, { kind, expectedRevision: 0, expectedGeneration: 0, timezone: "Africa/Cairo", allDay: false,
      startsAtUtc, endsAtUtc, draft, idempotencyKey: `${id}-save` });
    await call("POST", `/schedules/${id}/publish`, { expectedRevision: saved.revision, expectedGeneration: saved.generation,
      operationId: `${id}-publish`, idempotencyKey: `${id}-publish`, ...more });
  };
  await call("GET", "/schedules");
  await schedule("8c6d1f0a-0000-4000-8000-000000000001", "offer", AT, LATER, { productIds: ["flat-white", "butter-croissant"],
    discount: { type: "price", value: 850 }, badge: "combo", title: DATA[locale].offer, titleAr: DATA.ar.offer }, { withPagePublish: true });
  await schedule("8c6d1f0a-0000-4000-8000-000000000002", "announcement", "2027-01-08T06:00:00.000Z", "2027-01-08T18:00:00.000Z",
    { message: { en: DATA.en.news, ar: DATA.ar.news } });
  // The page is online, so no screen warns that it is not: products first, then the page, as the Publish button does.
  const catalog = await call("GET", "/catalog");
  await call("POST", "/catalog/publish", { expectedRevision: catalog.revision });
  const draft = await call("GET", "/draft");
  await call("POST", "/publish", { expectedDraftRevision: draft.draftRevision, operationId: "help-publish", idempotencyKey: "help-publish" });
  await call("POST", "/media", await readFile(join(root, "workers/phase1-foundation/public/profile-assets/site/assets/the-bar-gallery.avif")), "image/avif");
}
