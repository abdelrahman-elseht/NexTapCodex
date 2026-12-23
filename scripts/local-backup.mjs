import { Buffer } from "node:buffer";
import { URL } from "node:url";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { lstat, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { backup, DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const configPath = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
const project = dirname(configPath);
const format = "nextap-local-d1-r2-backup-v1";
const databaseFile = "nextap-local.sqlite";
const manifestFile = "manifest.json";
const buckets = ["PRIVATE_MEDIA", "PUBLIC_OUTPUT"];
const dbDirectory = "miniflare-D1DatabaseObject";
export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function canonicalJson(input) {
  return JSON.stringify(input, (_, entry) => {
    if (entry instanceof Uint8Array) return { sqliteBlob: Buffer.from(entry).toString("hex") };
    if (typeof entry === "bigint") return { sqliteInteger: entry.toString() };
    if (typeof entry === "object" && entry && !Array.isArray(entry)) {
      return Object.fromEntries(
        Object.keys(entry)
          .sort()
          .map((key) => [key, entry[key]]),
      );
    }
    return entry;
  });
}

function assertEqual(actual, expected, label) {
  if (canonicalJson(actual) !== canonicalJson(expected)) throw new Error(label);
}

async function configForRecovery() {
  // wrangler.jsonc may carry JSONC trailing commas; strip them before strict JSON parsing.
  const config = JSON.parse((await readFile(configPath, "utf8")).replace(/,\s*([}\]])/g, "$1"));
  const db = config.d1_databases[0];
  if (
    config.vars.APP_ENV !== "local" ||
    config.d1_databases.length !== 1 ||
    db.binding !== "DB" ||
    db.database_id !== "local-only" ||
    db.remote ||
    !db.migrations_dir ||
    config.r2_buckets.length !== buckets.length ||
    !buckets.every((binding) => config.r2_buckets.some((bucket) => bucket.binding === binding && bucket.bucket_name.startsWith("nextap-local-") && !bucket.remote))
  ) {
    throw new Error("Recovery requires the checked-in NexTap local D1 and R2 bindings");
  }
  return { migrationDirectory: resolve(project, db.migrations_dir) };
}

export async function validateMigrationContract() {
  const { migrationDirectory } = await configForRecovery();
  const names = (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql")).sort();
  if (!names.length) throw new Error("No checked-in SQL migrations exist");
  const db = new DatabaseSync(":memory:");
  try {
    const migrations = [];
    for (const name of names) {
      const sql = await readFile(join(migrationDirectory, name));
      db.exec(sql.toString("utf8"));
      migrations.push({ name, sha256: sha256(sql) });
    }
    return { migrations, schema: applicationSchema(db) };
  } finally {
    db.close();
  }
}

function applicationSchema(db) {
  return db
    .prepare(
      `
    SELECT type, name, tbl_name, sql FROM sqlite_schema
    WHERE name NOT GLOB 'sqlite_*' AND tbl_name NOT IN ('d1_migrations', '_cf_KV')
    ORDER BY type, name
  `,
    )
    .all();
}

function tableInventory(db, schema) {
  return schema
    .filter(({ type }) => type === "table")
    .map(({ name }) => {
      const rows = db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`);
      rows.setReadBigInts(true);
      const sortedRows = rows.all().map(canonicalJson).sort();
      return {
        name,
        count: sortedRows.length,
        sha256: sha256(canonicalJson(sortedRows)),
      };
    });
}

function appendReference(references, bucket, key, byteLength, hash) {
  if (typeof key !== "string" || !key || !Number.isSafeInteger(byteLength) || byteLength < 0 || typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) {
    throw new Error("D1 contains an invalid R2 object reference");
  }
  const file = `r2-${sha256(canonicalJson([bucket, key]))}.bin`;
  const reference = { bucket, key, byteLength, sha256: hash, file };
  if (references.has(file)) {
    assertEqual(reference, references.get(file), `Conflicting D1 references for ${bucket}/${key}`);
  }
  references.set(file, reference);
}

function publicationReferences(db, references) {
  const publicationRows = db
    .prepare(
      `
    SELECT id, business_id, page_id, version, html_key, html_bytes, html_sha256, manifest_json
    FROM page_publications ORDER BY id
  `,
    )
    .all();
  for (const publication of publicationRows) {
    const manifest = JSON.parse(publication.manifest_json);
    const { id, business_id, page_id, version, html_key, html_bytes, html_sha256 } = publication;
    if (
      manifest.schemaVersion !== 1 ||
      manifest.publicationId !== id ||
      manifest.businessId !== business_id ||
      manifest.pageId !== page_id ||
      manifest.version !== version ||
      !Array.isArray(manifest.artifacts) ||
      !manifest.artifacts.some((artifact) => artifact.key === html_key)
    ) {
      throw new Error(`Invalid publication manifest for ${id}`);
    }
    appendReference(references, "PUBLIC_OUTPUT", html_key, html_bytes, html_sha256);
    for (const artifact of manifest.artifacts) {
      appendReference(references, "PUBLIC_OUTPUT", artifact.key, artifact.byteLength, artifact.sha256);
    }
    const manifestBytes = Buffer.from(publication.manifest_json);
    const manifestSha = sha256(manifestBytes);
    const manifestKey = `publications/${business_id}/${page_id}/v${version}/${manifestSha}.json`;
    appendReference(references, "PUBLIC_OUTPUT", manifestKey, manifestBytes.byteLength, manifestSha);
  }
}

function storedReferences(db) {
  const references = new Map();
  const assets = db
    .prepare(
      `
    SELECT object_key, byte_length, sha256, privacy FROM media_assets WHERE deleted_at IS NULL
  `,
    )
    .all();
  for (const asset of assets) {
    appendReference(references, asset.privacy === "private" ? "PRIVATE_MEDIA" : "PUBLIC_OUTPUT", asset.object_key, asset.byte_length, asset.sha256);
  }
  const publicationMedia = db
    .prepare(
      `
    SELECT m.object_key, m.byte_length, m.sha256, a.privacy, a.deleted_at,
      p.id = bp.published_publication_id AS active
    FROM publication_media m
    JOIN media_assets a ON a.id = m.media_asset_id
    JOIN page_publications p ON p.id = m.publication_id
    JOIN business_pages bp ON bp.id = p.page_id
  `,
    )
    .all();
  for (const media of publicationMedia) {
    if (media.active && (media.deleted_at || media.privacy !== "public")) {
      throw new Error(`Active publication has unavailable or private media ${media.object_key}`);
    }
    if (!media.deleted_at) {
      appendReference(references, "PUBLIC_OUTPUT", media.object_key, media.byte_length, media.sha256);
    }
  }
  publicationReferences(db, references);
  return [...references.keys()].sort().map((key) => references.get(key));
}

export function inspectSnapshot(path, contract) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const schema = applicationSchema(db);
    assertEqual(schema, contract.schema, "D1 schema differs from the checked-in migration contract");
    const applied = db
      .prepare("SELECT name FROM d1_migrations ORDER BY id")
      .all()
      .map(({ name }) => name);
    assertEqual(
      applied,
      contract.migrations.map(({ name }) => name),
      "D1 migration ledger differs from the checked-in migration set",
    );
    assertEqual(db.prepare("PRAGMA integrity_check").all(), [{ integrity_check: "ok" }], "D1 integrity check failed");
    assertEqual(db.prepare("PRAGMA foreign_key_check").all(), [], "D1 foreign key verification failed");
    return {
      schemaSha256: sha256(canonicalJson(schema)),
      tables: tableInventory(db, schema),
      references: storedReferences(db),
    };
  } finally {
    db.close();
  }
}

export async function withLocalBindings(state, action) {
  return action({
    initialize: () => localRuntime(state, { action: "initialize" }),
    list: (bucket) => localRuntime(state, { action: "list", bucket }),
    get: (bucket, key, output) => localRuntime(state, { action: "get", bucket, key, output }),
    put: (bucket, key, input, metadata) => localRuntime(state, { action: "put", bucket, key, input, ...metadata }),
    batch: (operations) => localRuntime(state, { action: "batch", operations }),
    exec: (sql) => localRuntime(state, { action: "exec", sql }),
  });
}

export function localRuntime(state, operation) {
  const runtime = fileURLToPath(new URL("./local-recovery-runtime.cjs", import.meta.url));
  const command = spawnSync(process.execPath, [runtime], {
    cwd: project,
    input: JSON.stringify({ ...operation, state, configPath }),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (command.status !== 0) throw new Error(command.stderr.trim() || "Local Wrangler binding operation failed");
  return JSON.parse(command.stdout || "{}");
}

export async function locateD1File(state) {
  const directory = join(state, "v3", "d1", dbDirectory);
  const files = await readdir(directory, { withFileTypes: true });
  const databases = files.filter((entry) => entry.isFile() && /^[a-f0-9]{64}\.sqlite$/.test(entry.name));
  if (databases.length !== 1) throw new Error(`Expected one Wrangler local D1 database, found ${databases.length}`);
  return join(directory, databases[0].name);
}

async function snapshotDatabase(source, output) {
  const database = new DatabaseSync(source, { readOnly: true });
  try {
    await backup(database, output);
  } finally {
    database.close();
  }
}

export function requireIntegrity(bytes, expected, label) {
  if (bytes.byteLength !== expected.byteLength || sha256(bytes) !== expected.sha256) {
    throw new Error(`Integrity check failed for ${label}`);
  }
}

export async function readR2Object(env, reference) {
  const { bucket, key } = reference;
  const temporary = await mkdtemp(join(tmpdir(), "nextap-r2-read-"));
  const file = join(temporary, "object.bin");
  try {
    const metadata = await env.get(bucket, key, file);
    const bytes = new Uint8Array(await readFile(file));
    requireIntegrity(bytes, reference, `${bucket}/${key}`);
    const httpMetadata = { ...metadata.httpMetadata };
    if (httpMetadata.cacheExpiry instanceof Date) httpMetadata.cacheExpiry = httpMetadata.cacheExpiry.toISOString();
    return {
      bytes,
      httpMetadata,
      customMetadata: metadata.customMetadata ?? {},
    };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

function overlaps(left, right) {
  function includes(parent, child) {
    const path = relative(parent, child);
    return !path || (!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`));
  }
  return includes(left, right) || includes(right, left);
}

export async function existingDirectory(path) {
  const resolved = await realpath(path);
  if (!(await lstat(resolved)).isDirectory()) throw new Error("Expected a local directory");
  return resolved;
}

export async function publishDirectory(destination, protectedDirectory, build) {
  const parent = await existingDirectory(dirname(destination));
  const target = join(parent, basename(destination));
  if (overlaps(target, protectedDirectory)) throw new Error("Source and destination directories must be separate");
  const existing = await lstat(target).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (existing) throw new Error(`Destination already exists: ${target}`);
  const staging = await mkdtemp(join(parent, ".nextap-recovery-"));
  try {
    const details = await build(staging);
    await rename(staging, target);
    return { destination: target, ...details };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export function recoveryArguments(mode) {
  const inputs = process.argv.slice(2);
  if (mode === "backup" && inputs[0] === "--daily") {
    if (inputs.length > 3) throw new Error("Usage: node scripts/local-backup.mjs --daily <backup-directory> [local-state-directory]");
    return {
      dailyDirectory: resolve(inputs[1] ?? join(project, ".local-backups")),
      state: resolve(inputs[2] ?? join(project, ".wrangler", "state")),
    };
  }
  if (inputs.length > 2 || inputs.some((input) => input.startsWith("-")) || (mode === "restore" && inputs.length !== 2)) {
    throw new Error(`Usage: node scripts/local-${mode}.mjs <backup-directory> ${mode === "backup" ? "[local-state-directory]" : "<new-local-state-directory>"}`);
  }
  return {
    artifact: resolve(inputs[0] ?? join(project, ".local-backups")),
    state: resolve(inputs[1] ?? join(project, ".wrangler", "state")),
  };
}

function snapshotName(date = new Date()) {
  return `snapshot-${date.toISOString().replaceAll(":", "-").replaceAll(".", "-")}`;
}

async function pruneSuccessfulSnapshots(directory, keep = 7) {
  const candidates = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^snapshot-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(entry.name)) continue;
    const path = join(directory, entry.name);
    let manifest;
    try {
      manifest = JSON.parse(await readFile(join(path, manifestFile), "utf8"));
    } catch {
      continue;
    }
    if (manifest.format !== format || manifest.environment !== "local" || !Number.isFinite(Date.parse(manifest.createdAt))) continue;
    candidates.push({ path, createdAt: Date.parse(manifest.createdAt), name: entry.name });
  }
  candidates.sort((left, right) => right.createdAt - left.createdAt || right.name.localeCompare(left.name));
  for (const candidate of candidates.slice(keep)) await rm(candidate.path, { recursive: true });
}

export async function backupLocal() {
  const { artifact: requestedArtifact, dailyDirectory, state } = recoveryArguments("backup");
  const source = await existingDirectory(state);
  let artifact = requestedArtifact;
  if (dailyDirectory) {
    const root = await existingDirectory(dailyDirectory);
    const timestamp = new Date();
    artifact = join(root, snapshotName(timestamp));
    while (await lstat(artifact).then(() => true, (error) => {
      if (error.code !== "ENOENT") throw error;
      return false;
    })) {
      timestamp.setMilliseconds(timestamp.getMilliseconds() + 1);
      artifact = join(root, snapshotName(timestamp));
    }
  }
  const contract = await validateMigrationContract();
  const sourceDatabase = await locateD1File(source);
  const report = await publishDirectory(artifact, source, async (staging) => {
    const snapshot = join(staging, databaseFile);
    await snapshotDatabase(sourceDatabase, snapshot);
    const { references, ...inventory } = inspectSnapshot(snapshot, contract);
    const operations = [
      ...buckets.map((bucket) => ({ action: "list", bucket })),
      ...references.map((reference) => ({
        action: "get",
        bucket: reference.bucket,
        key: reference.key,
        output: join(staging, reference.file),
      })),
    ];
    const results = localRuntime(source, { action: "batch", operations });
    for (const [index, bucket] of buckets.entries()) {
      const expected = references
        .filter((reference) => reference.bucket === bucket)
        .map(({ key }) => key)
        .sort();
      assertEqual(results[index].map(({ key }) => key).sort(), expected, "Local R2 inventory contains objects outside the D1 backup references");
    }
    const objects = references.map((reference, index) => {
      const metadata = results[buckets.length + index];
      return {
        ...reference,
        ...metadata,
        metadataSha256: sha256(canonicalJson(metadata)),
      };
    });
    for (const object of objects) {
      requireIntegrity(await readFile(join(staging, object.file)), object, `${object.bucket}/${object.key}`);
    }
    const bytes = await readFile(snapshot);
    const manifest = {
      format,
      environment: "local",
      createdAt: new Date().toISOString(),
      migrations: contract.migrations,
      database: {
        file: databaseFile,
        byteLength: bytes.byteLength,
        sha256: sha256(bytes),
        ...inventory,
      },
      objectCount: objects.length,
      objects,
    };
    await writeFile(join(staging, manifestFile), `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    return {
      tableCount: inventory.tables.length,
      objectCount: objects.length,
      databaseSha256: manifest.database.sha256,
    };
  });
  if (dailyDirectory) await pruneSuccessfulSnapshots(dailyDirectory);
  process.stdout.write(`${JSON.stringify(report)}\n`);
}

export { assertEqual, canonicalJson, databaseFile, format, manifestFile };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await backupLocal();
}
