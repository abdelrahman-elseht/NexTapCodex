import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { inspectSnapshot, locateD1File, validateMigrationContract } from "../../scripts/local-backup.mjs";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const recovery = join(project, "scripts");
const runtimePath = join(recovery, "local-recovery-runtime.cjs");
const wranglerConfig = join(project, "wrangler.jsonc");
const tempRoots: string[] = [];

function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function runtime(state: string, operation: Record<string, unknown>): string {
  return execFileSync(process.execPath, [runtimePath], {
    cwd: project,
    input: JSON.stringify({ ...operation, state, configPath: wranglerConfig }),
    encoding: "utf8",
  });
}

async function temporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "nextap-local-recovery-test-"));
  tempRoots.push(path);
  return path;
}

async function createSyntheticSource(state: string): Promise<{ privateBytes: Buffer; publicBytes: Buffer }> {
  const privateBytes = Buffer.from("synthetic-private-original\0v1");
  const publicBytes = Buffer.from("synthetic-public-derivative\0v1");
  const migrationDirectory = join(project, "infra/cloudflare/d1/migrations");
  const databaseDirectory = join(state, "v3/d1/miniflare-D1DatabaseObject");
  await mkdir(databaseDirectory, { recursive: true });
  const databasePath = join(
    databaseDirectory,
    "5160ce6d4126c39adcd52b898c49c6259b4619ad66de90ea793a6ae8c59c185b.sqlite",
  );
  const database = new DatabaseSync(databasePath);
  try {
    for (const name of (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort()) {
      database.exec(await readFile(join(migrationDirectory, name), "utf8"));
    }
    database.exec(
      "CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, applied_at TEXT NOT NULL);",
    );
    const insertMigration = database.prepare("INSERT INTO d1_migrations (name, applied_at) VALUES (?, ?)");
    for (const [index, name] of (await readdir(migrationDirectory))
      .filter((file) => file.endsWith(".sql"))
      .sort()
      .entries()) {
      insertMigration.run(name, String(index + 1));
    }
    database.exec(`INSERT INTO businesses (id,name,status,created_at,updated_at) VALUES ('biz-recovery','Recovery Fixture','active','2026-11-30','2026-11-30');
      INSERT INTO business_pages (id,business_id,page_kind,title,slug,language,template_id,has_menu,created_at,updated_at)
        VALUES ('page-recovery','biz-recovery','main','Recovery Fixture','recovery-fixture','en','profile-default',0,'2026-11-30','2026-11-30');
      INSERT INTO media_assets (id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
        VALUES ('asset-private','biz-recovery','page-recovery','private','original','private/biz-recovery/page-recovery/original.png','image/png',${privateBytes.byteLength},'${digest(privateBytes)}','2026-11-30'),
               ('asset-public','biz-recovery','page-recovery','public','derivative','media/biz-recovery/page-recovery/derivative.webp','image/webp',${publicBytes.byteLength},'${digest(publicBytes)}','2026-11-30');`);
  } finally {
    database.close();
  }
  const objects = [];
  for (const [bucket, key, bytes, contentType] of [
    ["PRIVATE_MEDIA", "private/biz-recovery/page-recovery/original.png", privateBytes, "image/png"],
    ["PUBLIC_OUTPUT", "media/biz-recovery/page-recovery/derivative.webp", publicBytes, "image/webp"],
  ] as const) {
    const input = join(state, `${digest(bytes)}.bin`);
    await writeFile(input, bytes);
    objects.push({
      bucket,
      key,
      input,
      httpMetadata: { contentType },
      customMetadata: {
        fixture: "recovery",
        visibility: bucket === "PRIVATE_MEDIA" ? "private" : "public",
      },
    });
  }
  runtime(state, { action: "put", objects });
  await Promise.all(objects.map(({ input }) => rm(input, { force: true })));
  return { privateBytes, publicBytes };
}

async function runBackup(artifact: string, state: string): Promise<void> {
  execFileSync(process.execPath, [join(recovery, "local-backup.mjs"), artifact, state], {
    cwd: project,
    stdio: "pipe",
  });
}

async function runDailyBackup(directory: string, state: string): Promise<void> {
  execFileSync(process.execPath, [join(recovery, "local-backup.mjs"), "--daily", directory, state], {
    cwd: project,
    stdio: "pipe",
  });
}

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe("local D1 and R2 recovery", () => {
  it("restores D1 rows and both referenced R2 objects into a fresh isolated target", async () => {
    const root = await temporaryDirectory();
    const state = join(root, "source-state");
    const artifact = join(root, "backup");
    const target = join(root, "restored-state");
    await mkdir(state);
    const expected = await createSyntheticSource(state);

    await runBackup(artifact, state);
    execFileSync(process.execPath, [join(recovery, "local-restore.mjs"), artifact, target], {
      cwd: project,
      stdio: "pipe",
    });

    const manifest = JSON.parse(await readFile(join(artifact, "manifest.json"), "utf8"));
    expect(manifest.objectCount).toBe(2);
    expect(manifest.database.tables.find((table: { name: string }) => table.name === "businesses")).toMatchObject({
      count: 1,
    });
    expect(manifest.database.tables.find((table: { name: string }) => table.name === "media_assets")).toMatchObject({
      count: 2,
    });
    const restoredDatabase = await locateD1File(target);
    const restoredInventory = inspectSnapshot(restoredDatabase, await validateMigrationContract());
    expect(restoredInventory.tables).toEqual(manifest.database.tables);

    const privateFile = join(root, "restored-private.bin");
    const publicFile = join(root, "restored-public.bin");
    const restored = JSON.parse(
      runtime(target, {
        action: "batch",
        operations: [
          {
            action: "get",
            bucket: "PRIVATE_MEDIA",
            key: "private/biz-recovery/page-recovery/original.png",
            output: privateFile,
          },
          {
            action: "get",
            bucket: "PUBLIC_OUTPUT",
            key: "media/biz-recovery/page-recovery/derivative.webp",
            output: publicFile,
          },
          { action: "list", bucket: "PRIVATE_MEDIA" },
          { action: "list", bucket: "PUBLIC_OUTPUT" },
          {
            action: "query",
            sql: "SELECT b.id AS business_id,p.id AS page_id,count(m.id) AS media_count FROM businesses b JOIN business_pages p ON p.business_id=b.id JOIN media_assets m ON m.page_id=p.id GROUP BY b.id,p.id",
          },
        ],
      }),
    );
    expect(await readFile(privateFile)).toEqual(expected.privateBytes);
    expect(await readFile(publicFile)).toEqual(expected.publicBytes);
    expect(restored[2]).toEqual([
      {
        key: "private/biz-recovery/page-recovery/original.png",
        size: expected.privateBytes.byteLength,
        httpMetadata: { contentType: "image/png" },
        customMetadata: { fixture: "recovery", visibility: "private" },
      },
    ]);
    expect(restored[3]).toEqual([
      {
        key: "media/biz-recovery/page-recovery/derivative.webp",
        size: expected.publicBytes.byteLength,
        httpMetadata: { contentType: "image/webp" },
        customMetadata: { fixture: "recovery", visibility: "public" },
      },
    ]);
    expect(digest(await readFile(privateFile))).toBe(
      manifest.objects.find((item: { bucket: string }) => item.bucket === "PRIVATE_MEDIA").sha256,
    );
    expect(digest(await readFile(publicFile))).toBe(
      manifest.objects.find((item: { bucket: string }) => item.bucket === "PUBLIC_OUTPUT").sha256,
    );

    expect(restored[4].results).toEqual([{ business_id: "biz-recovery", page_id: "page-recovery", media_count: 2 }]);
  });

  it("refuses missing, extra, and corrupt artifacts before creating restore targets", async () => {
    const root = await temporaryDirectory();
    const state = join(root, "source-state");
    const artifact = join(root, "backup");
    await mkdir(state);
    await createSyntheticSource(state);
    await runBackup(artifact, state);
    const manifest = JSON.parse(await readFile(join(artifact, "manifest.json"), "utf8"));
    for (const defect of ["missing", "extra", "corrupt"] as const) {
      const damaged = join(root, `damaged-${defect}`);
      const target = join(root, `restore-target-${defect}`);
      await mkdir(damaged);
      for (const filename of await readdir(artifact)) {
        await writeFile(join(damaged, filename), await readFile(join(artifact, filename)));
      }
      if (defect === "missing") await rm(join(damaged, manifest.objects[0].file));
      if (defect === "extra") await writeFile(join(damaged, "untracked.bin"), "extra");
      if (defect === "corrupt") await writeFile(join(damaged, manifest.objects[0].file), "corrupt bytes");

      expect(() =>
        execFileSync(process.execPath, [join(recovery, "local-restore.mjs"), damaged, target], {
          cwd: project,
          stdio: "pipe",
        }),
      ).toThrow();
      await expect(readFile(target)).rejects.toThrow();
      await expect(readdir(target)).rejects.toThrow();
    }
  });

  it("keeps the newest seven successful daily snapshots and leaves failed artifacts untouched", async () => {
    const root = await temporaryDirectory();
    const state = join(root, "source-state");
    const backups = join(root, "backups");
    await mkdir(state);
    await mkdir(backups);
    await createSyntheticSource(state);

    const priorSnapshots = Array.from({ length: 8 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 0, index + 1));
      return `snapshot-${date.toISOString().replaceAll(":", "-").replaceAll(".", "-")}`;
    });
    for (const [index, name] of priorSnapshots.entries()) {
      const path = join(backups, name);
      await mkdir(path);
      await writeFile(
        join(path, "manifest.json"),
        JSON.stringify({
          format: "nextap-local-d1-r2-backup-v1",
          environment: "local",
          createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
        }),
      );
    }
    const failedSnapshot = join(backups, "snapshot-2026-01-09T00-00-00-000Z");
    await mkdir(failedSnapshot);
    await writeFile(join(failedSnapshot, "manifest.json"), "not a completed backup");

    await runDailyBackup(backups, state);

    const entries = await readdir(backups);
    const successful = entries.filter((name) => name.startsWith("snapshot-") && name !== "snapshot-2026-01-09T00-00-00-000Z");
    expect(successful).toHaveLength(7);
    expect(successful).not.toContain(priorSnapshots[0]);
    expect(successful).toContain(priorSnapshots[7]);
    const newest = successful.find((name) => !priorSnapshots.includes(name));
    expect(newest).toBeDefined();
    expect(await readFile(join(backups, newest!, "manifest.json"), "utf8")).toContain('"environment": "local"');
    expect(entries).toContain("snapshot-2026-01-09T00-00-00-000Z");
  });
});
