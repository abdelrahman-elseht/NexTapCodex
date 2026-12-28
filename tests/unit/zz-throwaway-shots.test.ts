// Throwaway: runs the wallet browser specs on GitHub and returns small pictures as text. Never merged.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
it("wallet in browsers", () => {
  const out = process.env.NEXTAP_EVIDENCE_DIR!, shots = "/tmp/shots";
  mkdirSync(out, { recursive: true }); mkdirSync(shots, { recursive: true });
  const run = spawnSync("npx", ["playwright", "test", "-c", "tests/e2e/playwright.config.ts", "wallet-webkit", "--project=mobile-chromium", "--reporter=list"], { encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, SHOTS: shots } });
  for (const lang of ["en", "ar"]) {
    const file = `${shots}/${lang}.jpg`;
    if (!existsSync(file)) continue;
    const text = readFileSync(file).toString("base64");
    for (let i = 0; i * 11900 < text.length; i += 1) writeFileSync(`${out}/${lang}-${i}.txt`, text.slice(i * 11900, (i + 1) * 11900));
  }
  expect(run.status, run.stdout.slice(-3000)).toBe(0);
}, 900_000);
