// Ownership: fails when git-tracked source, script, test, infra, or doc text contains
// encoding corruption: UTF-8 text re-decoded as Windows-1252 (mojibake), literal "????"
// runs inside string literals, or U+FFFD replacement characters. Excludes generated and
// vendor folders, untracked files, and this script. Run via `npm run check:encoding`.
// Patterns are built from numeric code points so this file stays ASCII-only.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

const roots = ["apps/", "workers/", "scripts/", "tests/", "infra/"];
const extensions = [".ts", ".tsx", ".js", ".mjs", ".cjs", ".css", ".sql", ".html", ".json", ".md"];
const excludedSegments = ["node_modules", "dist", ".wrangler"];
const selfPath = "scripts/check-encoding.mjs";

const char = (code) => String.fromCharCode(code);
const chars = (...codes) => codes.map(char).join("");
const range = (from, to) => `${char(from)}-${char(to)}`;
const cls = (...parts) => `[${parts.join("")}]`;

// Windows-1252 readings of UTF-8 lead bytes: D8/D9 (Arabic), E2 80 xx (punctuation),
// E2 88 92 (minus sign), C2 B7 / C2 A0 (middle dot, non-breaking space).
const mojibake = new RegExp([
  char(0xd8) + cls(range(0xa0, 0xff)),
  char(0xd9) + cls(
    range(0x80, 0xff),
    chars(0x152, 0x153, 0x160, 0x161, 0x178, 0x17d, 0x17e, 0x192, 0x2c6, 0x2dc, 0x2013, 0x2014),
    range(0x2018, 0x201e),
    range(0x2020, 0x2022),
    chars(0x2026, 0x2030, 0x2039, 0x203a, 0x20ac, 0x2122),
  ),
  chars(0xe2, 0x20ac),
  chars(0xe2, 0x2c6),
  char(0xc2) + cls(chars(0xb7, 0xa0)),
].join("|"));

const checks = [
  { name: "mojibake (UTF-8 decoded as Windows-1252)", pattern: mojibake },
  { name: 'literal "????" replacement inside a string', pattern: /["'`][^"'`]*\?{4,}/ },
  { name: "U+FFFD replacement character", pattern: new RegExp(char(0xfffd)) },
];

const trackedFiles = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\0")
  .filter((file) => file && file !== selfPath)
  .filter((file) => existsSync(file))
  .filter((file) => roots.some((root) => file.startsWith(root)))
  .filter((file) => extensions.some((extension) => file.endsWith(extension)))
  .filter((file) => !file.split("/").some((segment) => excludedSegments.includes(segment) || segment.startsWith(".tmp-")));

const findings = [];
for (const file of trackedFiles) {
  const lines = (await readFile(file, "utf8")).split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const { name, pattern } of checks) {
      if (pattern.test(line)) {
        findings.push(`${file}:${index + 1}: ${name}`);
      }
    }
  });
}

if (findings.length) {
  console.error(`Encoding check failed: ${findings.length} finding(s)`);
  for (const finding of findings) {
    console.error(`  ${finding}`);
  }
  process.exitCode = 1;
} else {
  console.log(`Encoding check passed: ${trackedFiles.length} tracked text files scanned`);
}
