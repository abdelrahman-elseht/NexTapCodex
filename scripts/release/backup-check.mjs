// Daily backup check (plan "Nightly backup timer", step 2). Run apart from the timer, it finds last night's backup run and
// checks that its export is in the private bucket, unzips, and holds the database's tables, so a late, dropped or
// switched-off backup is noticed the same day: a failed run makes GitHub email the owner. Read-only: it reads the run list
// and downloads one export to the runner's temp folder, which the workflow deletes. The log is public, so it prints only
// the run number, sizes and a table count, never a row, a link or a secret.
// Usage: node backup-check.mjs pick   (env GITHUB_TOKEN, GITHUB_REPOSITORY, BACKUP_REF, BACKUP_MAX_HOURS) -> prints the run id
//        node backup-check.mjs verify <file.sql.gz>
import { readFile, appendFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

/** The title the Staging workflow gives a backup run (staging.yml run-name). */
export const BACKUP_RUN_TITLE = "Staging backup";

/** The newest successful backup run started within maxHours of now, or null. */
export function latestBackupRun(runs, nowMs, maxHours) {
  const since = nowMs - maxHours * 3_600_000;
  const fresh = runs.filter((run) => run.display_title === BACKUP_RUN_TITLE && run.conclusion === "success"
    && Date.parse(run.created_at) >= since && /^[0-9]+$/.test(String(run.id)));
  fresh.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return fresh[0] ?? null;
}

/** Sizes and table count of a gzipped D1 export; throws when it is empty, not gzip, or has no tables. */
export function describeBackup(gzipped) {
  if (!gzipped || gzipped.byteLength === 0) throw new Error("backup_empty");
  let sql;
  try { sql = gunzipSync(gzipped).toString("utf8"); } catch { throw new Error("backup_not_gzip"); }
  const tables = (sql.match(/CREATE TABLE/gi) ?? []).length;
  if (tables === 0) throw new Error("backup_has_no_tables");
  return { compressedBytes: gzipped.byteLength, sqlBytes: Buffer.byteLength(sql), tables };
}

async function pick() {
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;
  const ref = process.env.BACKUP_REF ?? "release/staging", maxHours = Number(process.env.BACKUP_MAX_HOURS ?? 30);
  if (!repo || !token) throw new Error("GITHUB_REPOSITORY and GITHUB_TOKEN are needed");
  const url = `https://api.github.com/repos/${repo}/actions/workflows/staging.yml/runs?branch=${encodeURIComponent(ref)}&event=workflow_dispatch&per_page=50`;
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`github_runs_${response.status}`);
  const { workflow_runs: runs = [] } = await response.json();
  const run = latestBackupRun(runs, Date.now(), maxHours);
  if (!run) {
    console.error(`::error::No successful "${BACKUP_RUN_TITLE}" run on ${ref} in the last ${maxHours} hours. Last night's backup is missing.`);
    process.exit(1);
  }
  console.log(run.id);
}

async function verify(path) {
  const facts = describeBackup(await readFile(path));
  const line = `Backup ok: ${facts.compressedBytes} bytes compressed, ${facts.sqlBytes} bytes of SQL, ${facts.tables} tables.`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [mode, file] = process.argv.slice(2);
  const run = mode === "pick" ? pick() : mode === "verify" && file ? verify(file) : Promise.reject(new Error("usage: pick | verify <file>"));
  run.catch((error) => { console.error(`::error::backup check: ${error.message}`); process.exit(1); });
}
