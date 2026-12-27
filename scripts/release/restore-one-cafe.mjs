// Restore one café's D1 rows from a backup export, leaving every other business as it is now
// (docs/runbooks/RESTORE_ONE_CAFE.md, Phase 3 task 8). D1 Time Travel can only put the whole database back, so this
// works from two `wrangler d1 export` files: the backup and the database as it is now.
//   plan:   node scripts/release/restore-one-cafe.mjs plan --backup backup.sql --current now.sql --slug test-cafe --out restore.sql
//   verify: node scripts/release/restore-one-cafe.mjs verify --backup backup.sql --before now.sql --after after.sql --slug test-cafe
// plan compares the café's rows by primary key and writes only DELETEs (rows the backup does not have), UPDATEs (rows
// that changed) and INSERTs (rows the backup has and now lacks), so unchanged parents are never deleted and no ON
// DELETE CASCADE or RESTRICT fires on them. It then runs that SQL on an in-memory copy of now.sql with foreign keys on
// and stops unless verify passes there. verify checks that the café's rows equal the backup's, that no other
// business's row changed, and that no new foreign-key problem appeared.
// Not restored (each is named in the runbook): nightly totals and tap counts (page_order_days, page_tap_days,
// tap_rollup_days, profile_analytics_daily,
// rebuilt from live counts, so a day is never lost or counted twice), history (audit_events, takedown_events), Wi-Fi
// sign-ups (wifi_leads, so expired guest details do not come back), full orders (page_order_records, for the same reason), shared tables with no business (owner sign-ins,
// staff, limits), R2 files, and each page's order book Durable Object, which a D1 restore never touches.
// Restored as café data, since nothing rebuilds them: the loyalty totals, free-item claims and flags (migration 0043).
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

export const NOT_RESTORED = ["page_order_days", "page_order_records", "page_tap_days", "tap_rollup_days", "profile_analytics_daily", "audit_events", "takedown_events", "wifi_leads"];
const SKIP = (table) => table.startsWith("sqlite_") || table.startsWith("_cf_") || table === "d1_migrations";

/** Loads a `wrangler d1 export` file into an in-memory database (foreign keys off while loading, as D1 exports). */
export function loadExport(sql) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = OFF");
  db.exec(sql);
  return db;
}

const ident = (name) => `"${name.replaceAll('"', '""')}"`;
const tables = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((row) => row.name).filter((name) => !SKIP(name));
const columns = (db, table) => db.prepare(`PRAGMA table_info(${ident(table)})`).all();
const literals = (db, sql, ...args) => db.prepare(sql).all(...args).map((row) => row.v);
const inList = (values) => (values.length ? `(${values.join(", ")})` : "(NULL)");

/** The café's ids in one database, as SQL literals: its business, pages, card batches, cards, media and publications. */
function idsIn(db, slug, businessId) {
  const business = businessId
    ? [literals(db, "SELECT quote(id) AS v FROM businesses WHERE id = ?", businessId)[0]].filter(Boolean)
    : literals(db, `SELECT DISTINCT quote(p.business_id) AS v FROM business_pages p
        LEFT JOIN slug_registry s ON s.page_id = p.id WHERE p.slug = ? OR s.slug = ?`, slug, slug);
  if (business.length > 1) throw new Error(`restore-one-cafe: "${slug}" belongs to more than one business`);
  if (!business.length) return null;
  const b = business[0];
  const pick = (sql) => literals(db, sql);
  const pages = pick(`SELECT quote(id) AS v FROM business_pages WHERE business_id = ${b}`);
  const batches = pick(`SELECT quote(id) AS v FROM card_batches WHERE business_id = ${b}`);
  const cards = pick(`SELECT quote(id) AS v FROM cards WHERE batch_id IN ${inList(batches)} OR assigned_page_id IN ${inList(pages)}`);
  const media = pick(`SELECT quote(id) AS v FROM media_assets WHERE business_id = ${b}`);
  const publications = pick(`SELECT quote(id) AS v FROM page_publications WHERE business_id = ${b}`);
  return { business: b, pages, batches, cards, media, publications };
}

/** A quote() literal back to its value ('it''s' -> it's, 12 -> 12). */
const unquote = (literal) => (/^'.*'$/s.test(literal) ? literal.slice(1, -1).replaceAll("''", "'") : Number(literal));
const union = (a, b) => [...new Set([...(a ?? []), ...(b ?? [])])].sort();

/**
 * The café's ids from the backup and from now together, so rows the café gained or lost since are both in scope.
 * @returns {{ business: string, pages: string[], batches: string[], cards: string[], media: string[], publications: string[] }}
 */
export function cafeScope(backup, current, { slug, businessId } = {}) {
  const fromBackup = idsIn(backup, slug, businessId);
  if (!fromBackup) throw new Error(`restore-one-cafe: "${slug ?? businessId}" is not in the backup`);
  const now = idsIn(current, slug, unquote(fromBackup.business)) ?? {};
  if (now.business && now.business !== fromBackup.business) throw new Error("restore-one-cafe: the slug points at another business now; restore by business id instead");
  const scope = {};
  for (const key of ["pages", "batches", "cards", "media", "publications"]) scope[key] = union(fromBackup[key], now[key]);
  scope.business = fromBackup.business;
  return scope;
}

/** The SQL condition that picks the café's rows in a table, or null for a table that belongs to no business. */
function predicate(db, table, scope) {
  const names = new Set(columns(db, table).map((column) => column.name));
  if (table === "businesses") return `id = ${scope.business}`;
  if (table === "cards") return `id IN ${inList(scope.cards)}`;
  if (table === "card_assignment_history") return `card_id IN ${inList(scope.cards)}`;
  if (table === "media_asset_renditions" || table === "media_asset_share_images") return `media_asset_id IN ${inList(scope.media)}`;
  if (table === "publication_media") return `publication_id IN ${inList(scope.publications)}`;
  if (names.has("business_id")) return `business_id = ${scope.business}`;
  if (names.has("page_id")) return `page_id IN ${inList(scope.pages)}`;
  return null;
}

/** Each row as its columns' SQL literals (quote()), keyed by its primary key's literals. */
function rows(db, table, where) {
  const cols = columns(db, table);
  const keyCols = cols.filter((column) => column.pk).sort((a, b) => a.pk - b.pk);
  const keys = (keyCols.length ? keyCols : cols).map((column) => column.name);
  const select = cols.map((column) => `quote(${ident(column.name)})`).join(", ");
  const out = new Map();
  for (const row of db.prepare(`SELECT ${select} FROM ${ident(table)}${where ? ` WHERE ${where}` : ""}`).all()) {
    const values = Object.values(row);
    const record = Object.fromEntries(cols.map((column, index) => [column.name, values[index]]));
    out.set(JSON.stringify(keys.map((key) => record[key])), record);
  }
  return { names: cols.map((column) => column.name), keys, rows: out };
}

/** Tables ordered parents first, by foreign keys (a cycle keeps its tables in name order; the plan defers foreign keys). */
function parentsFirst(db, list) {
  const wanted = new Set(list);
  const parents = new Map(list.map((table) => [table, db.prepare(`PRAGMA foreign_key_list(${ident(table)})`).all()
    .map((fk) => fk.table).filter((parent) => parent !== table && wanted.has(parent))]));
  const done = [];
  const visiting = new Set();
  const visit = (table) => {
    if (done.includes(table) || visiting.has(table)) return;
    visiting.add(table);
    for (const parent of parents.get(table)) visit(parent);
    visiting.delete(table);
    done.push(table);
  };
  for (const table of list) visit(table);
  return done;
}

const whereKey = (keys, record) => keys.map((key) => (record[key] === "NULL" ? `${ident(key)} IS NULL` : `${ident(key)} = ${record[key]}`)).join(" AND ");

/** The restore SQL and a per-table count of what it changes. */
export function buildPlan(backup, current, scope) {
  const restorable = tables(backup).filter((table) => !NOT_RESTORED.includes(table) && predicate(backup, table, scope));
  const order = parentsFirst(backup, restorable);
  const deletes = [];
  const updates = [];
  const inserts = [];
  const counts = [];
  for (const table of order) {
    if (!tables(current).includes(table)) throw new Error(`restore-one-cafe: table ${table} is in the backup but not in the database now`);
    const was = rows(backup, table, predicate(backup, table, scope));
    const now = rows(current, table, predicate(current, table, scope));
    if (was.names.join() !== now.names.join()) throw new Error(`restore-one-cafe: ${table} has different columns now than in the backup; restore into a database at the backup's migration first`);
    const count = { table, delete: 0, update: 0, insert: 0 };
    for (const [key, record] of now.rows) {
      const old = was.rows.get(key);
      if (!old) { deletes.unshift(`DELETE FROM ${ident(table)} WHERE ${whereKey(now.keys, record)};`); count.delete++; }
      else if (JSON.stringify(old) !== JSON.stringify(record)) {
        const set = was.names.filter((name) => !was.keys.includes(name) && old[name] !== record[name]).map((name) => `${ident(name)} = ${old[name]}`);
        updates.push(`UPDATE ${ident(table)} SET ${set.join(", ")} WHERE ${whereKey(was.keys, old)};`);
        count.update++;
      }
    }
    for (const [key, record] of was.rows) {
      if (now.rows.has(key)) continue;
      inserts.push(`INSERT INTO ${ident(table)} (${was.names.map(ident).join(", ")}) VALUES (${was.names.map((name) => record[name]).join(", ")});`);
      count.insert++;
    }
    if (count.delete || count.update || count.insert) counts.push(count);
  }
  const sql = ["PRAGMA defer_foreign_keys = on;", ...deletes, ...updates, ...inserts, ""].join("\n");
  return { sql, counts };
}

const fkProblems = (db) => new Set(db.prepare("PRAGMA foreign_key_check").all().map((row) => JSON.stringify(row)));

/** Problems found when the café's rows in `after` are compared with `backup` and everything else with `before`. */
export function verify(backup, before, after, scope) {
  const problems = [];
  for (const table of tables(before)) {
    if (!tables(after).includes(table)) { problems.push(`${table}: missing after the restore`); continue; }
    const where = predicate(before, table, scope);
    const outside = where ? `NOT (${where})` : "";
    const same = (a, b) => JSON.stringify([...a.rows.entries()].sort()) === JSON.stringify([...b.rows.entries()].sort());
    if (!same(rows(before, table, outside), rows(after, table, outside))) problems.push(`${table}: rows of another business changed`);
    if (where && !NOT_RESTORED.includes(table) && tables(backup).includes(table) && !same(rows(backup, table, where), rows(after, table, where))) problems.push(`${table}: the café's rows differ from the backup`);
  }
  const old = fkProblems(before);
  const added = [...fkProblems(after)].filter((row) => !old.has(row));
  if (added.length) problems.push(`${added.length} new foreign-key problem(s), first: ${added[0]}`);
  return problems;
}

/** Runs the plan on an in-memory copy of `currentSql` with foreign keys on (as D1 does) and verifies the result. */
export function rehearse(backup, currentSql, plan, scope) {
  const before = loadExport(currentSql);
  const after = loadExport(currentSql);
  after.exec("PRAGMA foreign_keys = ON");
  after.exec(`BEGIN;\n${plan.sql}\nCOMMIT;`);
  return verify(backup, before, after, scope);
}

function args(argv) {
  const out = { mode: argv[0] };
  for (let index = 1; index < argv.length; index += 2) {
    if (!argv[index].startsWith("--") || argv[index + 1] === undefined) throw new Error(`restore-one-cafe: unexpected ${argv[index]}`);
    out[argv[index].slice(2)] = argv[index + 1];
  }
  if (!out.slug && !out.business) throw new Error("restore-one-cafe: give --slug or --business");
  return out;
}

const table = (counts) => ["| table | delete | update | insert |", "|---|---|---|---|", ...counts.map((c) => `| ${c.table} | ${c.delete} | ${c.update} | ${c.insert} |`)].join("\n");

function main(argv) {
  const options = args(argv);
  const read = (name) => { if (!options[name]) throw new Error(`restore-one-cafe: give --${name}`); return readFileSync(options[name], "utf8"); };
  const backup = loadExport(read("backup"));
  if (options.mode === "plan") {
    const currentSql = read("current");
    const scope = cafeScope(backup, loadExport(currentSql), { slug: options.slug, businessId: options.business });
    const plan = buildPlan(backup, loadExport(currentSql), scope);
    const problems = rehearse(backup, currentSql, plan, scope);
    if (problems.length) throw new Error(`restore-one-cafe: the rehearsal on a copy failed, nothing written:\n- ${problems.join("\n- ")}`);
    if (!options.out) throw new Error("restore-one-cafe: give --out");
    writeFileSync(options.out, plan.sql);
    console.log(`Restore plan for business ${scope.business} (${scope.pages.length} page(s)); rehearsed on a copy: passed.\n\n${plan.counts.length ? table(plan.counts) : "Nothing differs from the backup."}`);
  } else if (options.mode === "verify") {
    const before = loadExport(read("before"));
    const after = loadExport(read("after"));
    const scope = cafeScope(backup, before, { slug: options.slug, businessId: options.business });
    const problems = verify(backup, before, after, scope);
    if (problems.length) throw new Error(`restore-one-cafe: verify failed:\n- ${problems.join("\n- ")}`);
    console.log(`Verified: the café's rows match the backup and no other business changed (not restored: ${NOT_RESTORED.join(", ")}).`);
  } else throw new Error("restore-one-cafe: the first word is plan or verify");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exit(1); }
}
