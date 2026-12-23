const { readFile, writeFile } = require("node:fs/promises");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { Miniflare, convertV4MiniflareOptions } = require("miniflare");

async function main() {
  const request = JSON.parse(readFileSync(0, "utf8"));
  const configPath = resolve(request.configPath);
  // wrangler.jsonc may carry JSONC trailing commas; strip them before strict JSON parsing.
  const config = JSON.parse((await readFile(configPath, "utf8")).replace(/,\s*([}\]])/g, "$1"));
  const persistPath = resolve(request.state, "v3");
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default {}",
      resourcePersistencePath: persistPath,
      d1Databases: { DB: config.d1_databases[0].binding },
      r2Buckets: Object.fromEntries(config.r2_buckets.map(({ binding, bucket_name }) => [binding, bucket_name])),
    }),
  );

  try {
    const db = await runtime.getD1Database("DB");
    const buckets = Object.fromEntries(
      await Promise.all(config.r2_buckets.map(async ({ binding }) => [binding, await runtime.getR2Bucket(binding)])),
    );
    async function execute(operation) {
      if (operation.action === "initialize") {
        await db.prepare("SELECT 1").first();
        return {};
      }
      if (operation.action === "list") {
        const objects = [];
        let cursor;
        do {
          const listing = await buckets[operation.bucket].list({
            limit: 1000,
            cursor,
            include: ["httpMetadata", "customMetadata"],
          });
          objects.push(
            ...listing.objects.map(({ key, size, httpMetadata, customMetadata }) => ({
              key,
              size,
              httpMetadata,
              customMetadata,
            })),
          );
          cursor = listing.truncated ? listing.cursor : undefined;
        } while (cursor);
        return objects;
      }
      if (operation.action === "get") {
        const object = await buckets[operation.bucket].get(operation.key);
        if (!object) throw new Error(`Missing local R2 object ${operation.bucket}/${operation.key}`);
        await writeFile(operation.output, new Uint8Array(await object.arrayBuffer()), { mode: 0o600 });
        return {
          httpMetadata: object.httpMetadata,
          customMetadata: object.customMetadata ?? {},
        };
      }
      if (operation.action === "put") {
        for (const object of operation.objects ?? [operation]) {
          const bytes = await readFile(object.input);
          const options = { customMetadata: object.customMetadata ?? {} };
          if (object.httpMetadata) options.httpMetadata = object.httpMetadata;
          await buckets[object.bucket].put(object.key, bytes, options);
        }
        return {};
      }
      if (operation.action === "exec") {
        for (const sql of operation.sql.match(/[^;]+;/g) ?? [operation.sql]) {
          await db.prepare(sql).run();
        }
        return {};
      }
      if (operation.action === "query") return db.prepare(operation.sql).all();
      throw new Error(`Unsupported local recovery operation: ${operation.action}`);
    }
    const results =
      request.action === "batch"
        ? await (async () => {
            if (!Array.isArray(request.operations)) throw new Error("Batch operations must be an array");
            const output = [];
            for (const operation of request.operations) output.push(await execute(operation));
            return output;
          })()
        : await execute(request);
    process.stdout.write(JSON.stringify(results));
  } finally {
    await runtime.dispose();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error}\n`);
  process.exitCode = 1;
});
