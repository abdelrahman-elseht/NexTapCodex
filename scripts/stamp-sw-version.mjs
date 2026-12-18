// Stamps the public service worker (workers/phase1-foundation/public/sw.js) with the content hash of itself and its
// routing script, so any change to either gives phones a new sw.js after a deploy. Run after editing either file:
// `node scripts/stamp-sw-version.mjs`. tests/unit/public-service-worker-version.test.ts fails while the stamp is stale.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const publicFolder = new URL("../workers/phase1-foundation/public/", import.meta.url);
export const swFile = new URL("./sw.js", publicFolder);
export const routingFile = new URL("./profile-assets/profile-sw-routing.js", publicFolder);
const stamp = /self\.nextapSwVersion = "([a-f0-9]{16})";/;

/** The stamp sw.js should carry: both files' text hashed, with sw.js's own stamp blanked. */
export function expectedSwVersion(sw = readFileSync(swFile, "utf8"), routing = readFileSync(routingFile, "utf8")) {
  const lf = (text) => text.replace(/\r\n/g, "\n");
  const blank = lf(sw).replace(stamp, 'self.nextapSwVersion = "0000000000000000";');
  return createHash("sha256").update(blank).update("\n").update(lf(routing)).digest("hex").slice(0, 16);
}

/** The stamp sw.js carries now, or null when the line is missing. */
export function currentSwVersion(sw = readFileSync(swFile, "utf8")) {
  return stamp.exec(sw)?.[1] ?? null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sw = readFileSync(swFile, "utf8");
  if (currentSwVersion(sw) === null) throw new Error("sw.js has no self.nextapSwVersion line");
  const version = expectedSwVersion(sw);
  writeFileSync(swFile, sw.replace(stamp, `self.nextapSwVersion = "${version}";`));
  console.log(`sw.js version ${version}`);
}
