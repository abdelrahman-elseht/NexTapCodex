// Owns the E2E (j10) workflow's result summary: reads one Playwright JSON report per spec file from the folder given
// as the first argument and writes summary.md there (one row per spec file, then each failing test with the start of
// its error). The workflow posts that text as its own check run, so results can be read from the GitHub API alone.
import console from "node:console";
import process from "node:process";
import { readFileSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const folder = process.argv[2] ?? "e2e-out";
const escapeCode = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const strip = (text) => String(text ?? "").replace(escapeCode, "");
const rows = [];
const failures = [];

function walk(suite, file, counts) {
  for (const child of suite.suites ?? []) walk(child, file, counts);
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      const status = test.status; // expected | unexpected | flaky | skipped
      if (status === "expected") counts.passed += 1;
      else if (status === "skipped") counts.skipped += 1;
      else if (status === "flaky") counts.flaky += 1;
      else {
        counts.failed += 1;
        const result = (test.results ?? []).find((item) => item.error) ?? {};
        let message = strip(result.error?.message ?? result.error?.value ?? "").split("\n").slice(0, 30).join("\n").slice(0, 2400); // enough for a received list in a deep-equality diff
        // a timeout's own message names no step: add the step it was waiting on (its other errors) and the spec line
        if (/^Test timeout/.test(message)) {
          const more = (result.errors ?? []).slice(1).map((error) => strip(error.message ?? "").split("\n").slice(0, 6).join("\n"));
          const at = result.errors?.find((error) => error.location)?.location;
          message = [message, ...more, at ? `at ${at.file.split("/").pop()}:${at.line}` : ""].filter(Boolean).join("\n").slice(0, 2400);
          // and what the page showed when it stopped (Playwright's page snapshot), since artifacts cannot be downloaded here
          const context = (result.attachments ?? []).find((item) => item.name === "error-context" && item.path);
          let snapshot = "";
          try { snapshot = context ? readFileSync(context.path, "utf8") : ""; } catch { snapshot = ""; }
          if (snapshot) message += `\npage at the timeout:\n${snapshot.split("\n").slice(0, 45).join("\n").slice(0, 2400)}`;
        }
        failures.push(`- ${file} › ${test.projectName} › ${spec.title}\n\n  \`\`\`\n  ${message.replace(/\n/g, "\n  ")}\n  \`\`\``);
      }
    }
  }
}

const names = (await readdir(folder)).filter((name) => name.endsWith(".json")).sort();
for (const name of names) {
  const file = name.replace(/\.json$/, ".spec.ts");
  const counts = { passed: 0, failed: 0, skipped: 0, flaky: 0 };
  let note = "";
  try {
    const report = JSON.parse(await readFile(join(folder, name), "utf8"));
    for (const suite of report.suites ?? []) walk(suite, file, counts);
    for (const error of report.errors ?? []) note ||= strip(error.message).split("\n")[0].slice(0, 200);
  } catch (error) {
    note = `no readable report: ${String(error).slice(0, 120)}`;
  }
  rows.push(`| ${file} | ${counts.passed} | ${counts.failed} | ${counts.skipped} | ${counts.flaky} | ${note.replace(/\|/g, "/")} |`);
}

const total = rows.length;
const text = [
  `${total} spec files, run one at a time.`,
  "",
  "| Spec | Passed | Failed | Skipped | Flaky | Note |",
  "|---|---|---|---|---|---|",
  ...rows,
  "",
  failures.length ? `## Failing tests (${failures.length})` : "No failing tests.",
  "",
  ...failures,
].join("\n");
await writeFile(join(folder, "summary.md"), text.slice(0, 65000), "utf8");
console.log(text.slice(0, 4000));

// this test branch only: the journey's pictures, small, in the job's log (its artifacts cannot be downloaded where they are read)
{
  const { default: sharp } = await import("sharp");
  const evidence = join(process.env.NEXTAP_EVIDENCE_DIR ?? "E:\\nextap-evidence\\product-s7", "journey-j11-friends-stamps");
  const print = async (path, name, width) => {
    const text = (await sharp(path).resize({ width }).webp({ quality: 82 }).toBuffer()).toString("base64");
    for (let at = 0, part = 0; at < text.length; at += 8000, part += 1) console.log(`PICTURE ${name} ${part} ${text.slice(at, at + 8000)}`);
  };
  for (const name of (await readdir(evidence).catch(() => [])).filter((file) => file.endsWith(".png")).sort()) await print(join(evidence, name), name, 780);
  for (const name of (await readdir(evidence).catch(() => [])).filter((file) => file.endsWith(".webm")).sort()) {
    const text = (await readFile(join(evidence, name))).toString("base64");
    for (let at = 0, part = 0; at < text.length; at += 8000, part += 1) console.log(`PICTURE ${name} ${part} ${text.slice(at, at + 8000)}`);
  }
  for (const root of [folder, "tests/e2e/.playwright-mcp/phase2-results"]) {
    for (const path of (await readdir(root, { recursive: true }).catch(() => [])).filter((file) => /test-failed-\d+\.png$/.test(file)).sort()) await print(join(root, path), `failed-${path.replace(/[^\w.]+/g, "-")}`, 390);
  }
}
