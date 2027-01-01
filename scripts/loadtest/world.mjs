// Makes the load test's synthetic world: one menu of 60 items with options and categories, and the cafes (10% big, 60%
// medium, 30% small, about 600 orders a day on average), each with a published page, tables, a locked counter phone with
// a signed-in cashier, the owner session it runs on and a push subscription. Returns them with the SQL that seeds D1.
// Names, numbers and addresses are invented; the tokens are random for this run and are never printed.
import { createHash, randomBytes } from "node:crypto";
import { assign, derive, shardOf } from "./spread.mjs";
import { newSubscription } from "./push.mjs";
import { pageCafes } from "./cafes.mjs";

const CATEGORIES = ["Hot drinks", "Cold drinks", "Breakfast", "Sandwiches", "Mains", "Desserts"];
const WORDS = ["Latte", "Mocha", "Tea", "Juice", "Cooler", "Omelette", "Toast", "Wrap", "Burger", "Club", "Pasta", "Grill", "Cake", "Waffle", "Pudding"];
const size = { title: { en: "Size" }, required: true, values: [{ label: { en: "Regular" } }, { label: { en: "Large" }, priceMinorDelta: 1500 }] };
const milk = { title: { en: "Milk" }, values: [{ label: { en: "Full cream" } }, { label: { en: "Oat" }, priceMinorDelta: 2000 }] };
const extra = { title: { en: "Extra" }, values: [{ label: { en: "Cheese" }, priceMinorDelta: 1200 }, { label: { en: "Sauce" }, priceMinorDelta: 500 }] };

export function menu() {
  const categories = CATEGORIES.map((title, i) => ({ id: `cat-${i}`, title: { en: title } }));
  const products = Array.from({ length: 60 }, (_, i) => {
    const group = Math.floor(i / 10);
    return { id: `item-${i}`, title: { en: `${WORDS[(i * 7 + group) % WORDS.length]} ${i + 1}` }, categoryIds: [`cat-${group}`], priceMinor: 3000 + (i % 13) * 700,
      visible: true, options: group < 2 ? [size, ...(i % 2 ? [milk] : [])] : i % 3 === 0 ? [extra] : [] };
  });
  return { categories, products, offers: [] };
}

const SIZES = [{ name: "big", share: 0.1, perDay: 1800, tables: 120 }, { name: "medium", share: 0.6, perDay: 600, tables: 60 }, { name: "small", share: 0.3, perDay: 210, tables: 30 }];
const q = (value) => value === null ? "NULL" : typeof value === "number" ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
const sha = (value) => createHash("sha256").update(value).digest("hex");

/** `pushBase`: where a cafe's pushes go; its driver's inbox and the cafe's number are added. The tokens and push keys
 * come from `secret`, so every driver builds the same world without being sent it. */
export function buildWorld(count, pushBase, { pages = 0, lateMinutes = 1, drivers = 1, secret = randomBytes(32).toString("base64url") } = {}) {
  const token = (label) => derive(secret, label).toString("base64url");
  const now = new Date().toISOString(), later = new Date(Date.now() + 25 * 86_400_000).toISOString();
  const catalog = menu();
  const snapshot = JSON.stringify({ catalog, profile: { currency: "EGP", language: "en" } });
  const cafes = [], tables = new Map();
  const add = (table, row) => { if (!tables.has(table)) tables.set(table, []); tables.get(table).push(row); };
  const sizeOf = (i) => count < 10 ? SIZES[i % 3] : i < count * 0.1 ? SIZES[0] : i < count * 0.7 ? SIZES[1] : SIZES[2];
  const owner = assign(Array.from({ length: count }, (_, i) => ({ i, weight: sizeOf(i).perDay })), drivers, pages);
  for (let i = 0; i < count; i++) {
    const kind = sizeOf(i);
    const id = String(i).padStart(4, "0");
    const cafe = { i, size: kind.name, weight: kind.perDay, tables: kind.tables, businessId: `lt-biz-${id}`, pageId: `lt-page-${id}`, slug: `lt-cafe-${id}`,
      session: token(`session:${i}`), counter: token(`counter:${i}`), push: newSubscription(derive(secret, `push:${i}`), derive(secret, `auth:${i}`)) };
    cafes.push(cafe);
    const email = `lt-${id}@loadtest.invalid`, identity = `lt-id-${id}`, issuer = "nextap:owner-email-code";
    add("businesses", { id: cafe.businessId, name: `Load Cafe ${id}`, status: "active", plan_tier: "T3", created_at: now, updated_at: now });
    add("business_pages", { id: cafe.pageId, business_id: cafe.businessId, page_kind: "main", title: `Load Cafe ${id}`, slug: cafe.slug, language: "en", created_at: now, updated_at: now });
    add("slug_registry", { slug: cafe.slug, page_id: cafe.pageId, kind: "canonical", created_at: now });
    add("page_publications", { id: `lt-pub-${id}`, page_id: cafe.pageId, business_id: cafe.businessId, version: 1, snapshot_json: snapshot, manifest_json: "{}",
      html_key: `lt/${id}`, html_sha256: "0".repeat(64), html_bytes: 0, verified_at: now, created_at: now });
    add("page_pager_settings", { page_id: cafe.pageId, table_count: kind.tables, updated_at: now });
    add("loyalty_programs", { business_id: cafe.businessId, enabled: 1, stamps_needed: 8, cooldown_minutes: 0, cashier_daily_cap: 2000, updated_at: now });
    add("owner_identities", { id: identity, issuer, subject: email, verified_email: email, email_key: email, created_at: now, updated_at: now });
    add("owner_memberships", { id: `lt-mem-${id}`, identity_id: identity, business_id: cafe.businessId, membership_kind: "owner", created_at: now, updated_at: now });
    add("owner_service_settings", { business_id: cafe.businessId, enabled: 1, updated_at: now });
    add("counter_cashiers", { id: `lt-cash-${id}`, business_id: cafe.businessId, name: "Cashier", role: "cashier", pin_salt: randomBytes(16).toString("hex"),
      pin_hash: randomBytes(32).toString("hex"), created_at: now, updated_at: now });
    add("counter_locks", { token_hash: sha(cafe.counter), id: `lt-lock-${id}`, business_id: cafe.businessId, page_id: cafe.pageId, identity_id: identity,
      label: "Counter", cashier_id: `lt-cash-${id}`, cashier_since: now, created_at: now });
    add("owner_sessions", { token_digest: sha(cafe.session), issuer, subject: email, verified_email: email, email_key: email, created_at: now, expires_at: later });
    add("pager_push_subscriptions", { id: `lt-sub-${id}`, page_id: cafe.pageId, endpoint: `${pushBase}/${shardOf(i, owner, drivers)}/${i}`, p256dh: cafe.push.p256dh, auth: cafe.push.auth,
      created_at: now, updated_at: now, counter_lock_id: `lt-lock-${id}` });
  }
  // the cafes that get a real cashier page: the shortest wait before an order is Late
  if (pages) for (const cafe of pageCafes(cafes, pages)) add("business_counter_settings", { business_id: cafe.businessId, late_after_minutes: lateMinutes, updated_at: now });
  return { cafes, menu: catalog, ...seedSql(tables) };
}

/** Multi-row inserts kept under D1's statement size (the snapshot is the big column), then the pages' publications. */
function seedSql(tables) {
  const statements = [];
  let rows = 0;
  for (const [table, list] of tables) {
    const columns = Object.keys(list[0]), head = `INSERT INTO ${table} (${columns.join(",")}) VALUES `;
    let values = [], length = head.length;
    const flush = () => { if (values.length) statements.push(`${head}${values.join(",")};`); values = []; length = head.length; };
    for (const row of list) {
      const value = `(${columns.map((column) => q(row[column])).join(",")})`;
      if (values.length && (length + value.length > 80_000 || values.length >= 50)) flush();
      values.push(value); length += value.length + 1; rows++;
    }
    flush();
  }
  statements.push("UPDATE business_pages SET published_publication_id='lt-pub-'||substr(id,9) WHERE id LIKE 'lt-page-%';");
  return { statements, rows };
}

/** Statements grouped into files or API calls of a bounded size. */
export function batches(statements, max = 900_000) {
  const out = [];
  for (const statement of statements) {
    if (!out.length || out.at(-1).length + statement.length > max) out.push("");
    out[out.length - 1] += `${statement}\n`;
  }
  return out;
}

const pick = (list, random) => list[Math.floor(random() * list.length)];
/** 1 to 6 lines with ids and options, as the guest's cart sends them, and the total the cart would show. */
export function basket(catalog, random) {
  const lines = 1 + Math.floor(random() ** 2 * 6);
  let total = 0;
  const items = Array.from({ length: lines }, () => {
    const product = pick(catalog.products, random), quantity = random() < 0.8 ? 1 : 2;
    const options = [];
    let unit = product.priceMinor;
    for (const group of product.options) {
      if (!group.required && random() < 0.6) continue;
      const choice = pick(group.values, random);
      options.push(`${group.title.en}: ${choice.label.en}`);
      unit += choice.priceMinorDelta ?? 0;
    }
    total += unit * quantity;
    return { id: product.id, name: product.title.en, quantity, ...(options.length ? { options } : {}) };
  });
  return { items, total };
}
