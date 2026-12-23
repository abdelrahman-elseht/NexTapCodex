import { lstat, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import {
  assertEqual,
  canonicalJson,
  databaseFile,
  existingDirectory,
  format,
  inspectSnapshot,
  locateD1File,
  manifestFile,
  publishDirectory,
  recoveryArguments,
  requireIntegrity,
  sha256,
  validateMigrationContract,
  localRuntime,
} from "./local-backup.mjs";

async function verifyArtifact(source, contract) {
  const manifest = JSON.parse(await readRegularFile(source, manifestFile));
  if (
    manifest.format !== format ||
    manifest.environment !== "local" ||
    !Array.isArray(manifest.objects) ||
    !manifest.database ||
    manifest.database.file !== databaseFile ||
    !Number.isFinite(Date.parse(manifest.createdAt))
  ) {
    throw new Error("Backup manifest is not a supported local D1/R2 artifact");
  }

  assertEqual(
    manifest.migrations,
    contract.migrations,
    "Backup migration hashes differ from the checked-in migration contract",
  );
  const databaseBytes = await readRegularFile(source, databaseFile);
  requireIntegrity(databaseBytes, manifest.database, databaseFile);

  const { references, ...inventory } = inspectSnapshot(join(source, databaseFile), contract);
  assertEqual(manifest.database.tables, inventory.tables, "Backup D1 table counts or hashes differ from the snapshot");
  assertEqual(manifest.database.schemaSha256, inventory.schemaSha256, "Backup schema hash differs from the snapshot");
  assertEqual(manifest.objectCount, references.length, "Backup R2 object count differs from D1 references");
  assertEqual(
    manifest.objects.map(({ bucket, key, file, byteLength, sha256 }) => ({
      bucket,
      key,
      file,
      byteLength,
      sha256,
    })),
    references,
    "Backup R2 inventory differs from D1 references",
  );

  const expectedFiles = [manifestFile, databaseFile, ...references.map(({ file }) => file)];
  assertEqual((await readdir(source)).sort(), expectedFiles.sort(), "Backup directory contains missing or extra files");
  for (const object of manifest.objects) {
    requireIntegrity(await readRegularFile(source, object.file), object, object.file);
    verifyMetadata(object);
  }
  return manifest;
}

async function readRegularFile(directory, file) {
  const path = join(directory, file);
  if (!(await lstat(path)).isFile()) throw new Error(`Expected a regular backup file: ${file}`);
  return readFile(path);
}

function verifyMetadata({ httpMetadata, customMetadata, metadataSha256, file }) {
  const metadata = { httpMetadata, customMetadata };
  for (const values of Object.values(metadata)) {
    if (
      !values ||
      typeof values !== "object" ||
      Array.isArray(values) ||
      !Object.values(values).every((value) => typeof value === "string")
    ) {
      throw new Error(`Invalid R2 metadata for ${file}`);
    }
  }
  if (sha256(canonicalJson(metadata)) !== metadataSha256)
    throw new Error(`Metadata integrity check failed for ${file}`);
}

async function restoreObjects(state, source, staging, objects) {
  const buckets = ["PRIVATE_MEDIA", "PUBLIC_OUTPUT"];
  const operations = [{ action: "initialize" }, ...buckets.map((bucket) => ({ action: "list", bucket }))];
  for (const object of objects) {
    const { bucket, key, file, httpMetadata, customMetadata } = object;
    const bytes = await readRegularFile(source, file);
    requireIntegrity(bytes, object, file);
    operations.push({
      action: "put",
      bucket,
      key,
      input: join(source, file),
      httpMetadata,
      customMetadata,
    });
  }
  const verificationFiles = objects.map((object, index) => join(staging, `verify-${index}.bin`));
  for (const [index, object] of objects.entries()) {
    operations.push({
      action: "get",
      bucket: object.bucket,
      key: object.key,
      output: verificationFiles[index],
    });
  }
  const results = localRuntime(state, { action: "batch", operations });
  for (const [index, bucket] of buckets.entries()) {
    const existing = results[index + 1];
    if (existing.length) throw new Error(`Restore target R2 bucket is not empty: ${bucket}`);
  }
  for (const [index, object] of objects.entries()) {
    const verifiedMetadata = results[1 + buckets.length + objects.length + index];
    const verifiedBytes = new Uint8Array(await readFile(verificationFiles[index]));
    requireIntegrity(verifiedBytes, object, object.file);
    assertEqual(
      verifiedMetadata,
      {
        httpMetadata: object.httpMetadata,
        customMetadata: object.customMetadata ?? {},
      },
      `Restored metadata differs for ${object.bucket}/${object.key}`,
    );
    await rm(verificationFiles[index], { force: true });
  }
}

const { artifact, state } = recoveryArguments("restore");
const source = await existingDirectory(artifact);
const contract = await validateMigrationContract();
const manifest = await verifyArtifact(source, contract);
const targetExists = await lstat(state).then(
  () => true,
  (error) => {
    if (error.code === "ENOENT") return false;
    throw error;
  },
);
if (targetExists) throw new Error("Restore requires a new local-state directory with no Wrangler Worker using it");
const report = await publishDirectory(state, source, async (staging) => {
  // Materialize Miniflare's D1 file once, then install the verified SQLite snapshot.
  // The target is new and is published only after all writes and verification finish.
  await restoreObjects(staging, source, staging, manifest.objects);
  const database = await locateD1File(staging);
  const replacement = `${database}.restore`;
  await rm(`${database}-wal`, { force: true });
  await rm(`${database}-shm`, { force: true });
  await rm(replacement, { force: true });
  await writeFile(replacement, await readFile(join(source, databaseFile)), {
    flag: "wx",
    mode: 0o600,
  });
  await rename(replacement, database);
  requireIntegrity(await readFile(database), manifest.database, "restored D1 snapshot");
  const verified = inspectSnapshot(database, contract);
  assertEqual(verified.tables, manifest.database.tables, "Restored D1 counts or hashes differ from the backup");
  return {
    backupCreatedAt: manifest.createdAt,
    tableCount: verified.tables.length,
    objectCount: manifest.objectCount,
    databaseSha256: manifest.database.sha256,
  };
});
process.stdout.write(`${JSON.stringify(report)}\n`);
