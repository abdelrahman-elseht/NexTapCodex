# Local Tooling

## Codex Windows elevated sandbox fails when `node_repl.exe` is locked

- **Status:** Recurring; worked around (reported 2026-12-06). Not a product defect.
- **Symptom:** Delegated Codex runs on Windows fail to start the elevated sandbox when `node_repl.exe` is locked by another process.
- **Workaround:** Delegated Codex runs disable the `node_repl` MCP server and app plugins. Heavy suites (full Vitest, `test:recovery`, Playwright E2E) run outside the sandbox.
- **Regression guard:** None in this repository; this is a host-tooling constraint. Record the execution environment with any suite result in [TRACEABILITY.md](../implementation/TRACEABILITY.md).

## Vitest D1 suites time out when the OS temp folder is on a busy hard disk

- **Status:** Recurring host constraint; verified 2026-12-06. Not a product or migration defect.
- **Symptom:** Miniflare-backed Vitest files hit 90 s hook/test timeouts (often in the per-statement migration `beforeEach`), with follow-on `fetch failed` errors and near-idle CPU. Runs that passed earlier in the day fail later.
- **Cause:** Miniflare stores D1/KV/R2 state under `os.tmpdir()`. On this host `TEMP`/`TMP` point to a SATA SMR hard disk (`F:`), and every migration statement commits to disk. Under parallel workers and other disk activity, each Miniflare startup took 35 s and each test file several minutes.
- **Evidence:** Same eight integration files with unchanged code: temp on SSD passed 44/44 in 27 s; temp on the hard disk failed 37/44 in 827 s. The full suite on SSD temp finishes in under a minute.
- **Workaround:** Point temp at a fast disk for test runs, for example `$env:TEMP=$env:TMP='E:\nextap-tmp'; npx vitest run`, or move the user `TEMP`/`TMP` off the hard disk. On this host use `E:` (SSD); `C:` is the Windows drive and must stay free. Record the temp location with suite results.
- **E2E state:** Playwright's local Worker persists D1/R2 under the repo `.wrangler/e2e` (same slow disk). Set `NEXTAP_E2E_STATE_DIR` to an SSD folder (for example `E:\nextap-tmp\e2e`) before `npm run test:e2e`; read by `tests/e2e/start-local-worker.mjs`.

## Source-reading tests fail on a Windows checkout (CRLF line endings)

- **Status:** Fixed 2026-12-17 (branch `j10-unit-green`); guarded by the root `.gitattributes`.
- **Symptom:** On the local Windows checkout only, Vitest files that read guest-page sources as text failed while the same commit passed in the cloud: `site-tap-areas` (cart-qty-btn 36 px, sg-forget 42 px, filter pills 7 px), `site-safe-urls` (`cssUrl` "missing" from `cart.js`), `site-menu-refresh` (`SyntaxError` in the extracted script) and `phase1-query-indexes` (expected SQL text not found). The page itself was fine.
- **Cause:** Git for Windows sets `core.autocrlf=true` in its system config, and the repository had no `.gitattributes`, so files were checked out with CRLF. These tests match sources with `\n`-based patterns, which stop matching on `\r\n`. The committed content was always LF.
- **Fix:** Root `.gitattributes` with `* text=auto eol=lf`, so every checkout is LF whatever the machine's Git config. An existing checkout needs its files rewritten once: `git rm --cached -r -q . && git reset --hard` (only with a clean working tree).
- **Regression guard:** `.gitattributes`; `git ls-files --eol` shows `w/lf` for text files.

## Mojibake in localized strings

- **Status:** Repaired 2026-12-07; guarded by `npm run check:encoding`.
- **Symptom:** Arabic UI strings show as mojibake such as `Ø§Ù„`, `â€`, `Â·`, or `âˆ’`, and some strings became literal `????`.
- **Cause:** Delegated agents wrote files through Windows PowerShell 5.1, whose default ANSI/OEM encoding re-decoded UTF-8 bytes as Windows-1252. Characters that could not round-trip were replaced with `????`.
- **Fix:** Reversed the cp1252-to-UTF-8 corruption and retranslated the lost `????` strings.
- **Regression guard:** `npm run check:encoding` (`scripts/check-encoding.mjs`) fails on mojibake patterns, `????` runs inside string literals, and U+FFFD in tracked text files. Prevention: write files as UTF-8 (the Write tool, or `Set-Content -Encoding utf8`), never the PowerShell default.

## Owner and staff apps render colourless (missing shadcn theme tokens)

- **Symptom:** owner and staff screens show plain black text on white, primary buttons look like text links, cards have dark borders, and the sidebar has no background.
- **Cause:** `components/styles.css` held only the ReUI status tokens (success, info, warning, invert). The shadcn base tokens (`--background`, `--primary`, `--border`, `--radius` and the rest) and the `@theme inline` mapping that Tailwind utilities such as `bg-primary` read were missing, most likely overwritten when a registry component was added.
- **Fix (2026-12-07):** restored the shadcn neutral base tokens, the `@theme inline` mapping, and the base `border-border` / `bg-background` rules, keeping the ReUI tokens. When adding registry components, merge their CSS into this file instead of replacing it.

## Vite dependency cache under `apps/*/node_modules/.vite` cannot be deleted (E2E web server fails with EPERM)

- **Symptom:** `npx playwright test` stops with `Process from config.webServer was not able to start` and `EPERM: operation not permitted, unlink '...apps\staff\node_modules\.vite\deps\...js'`. Deleting the folder by hand is also denied.
- **Cause:** a delegated Codex run created the cache inside its Windows sandbox; the files' ACL gives the normal user read/write but not delete, so Vite cannot re-optimise when its config changes.
- **Workaround:** run E2E with `NEXTAP_VITE_CACHE_DIR=E:\nextap-tmp\vite` (both app Vite configs honour it), which moves the cache off the repo. To remove the stale folder, an administrator runs `takeown /f <repo>\apps\staff\node_modules\.vite /r /d y` then deletes it.

## Full Playwright suite: 52 failures that also fail on release/staging

- **Symptom:** the full Playwright E2E suite run against the demo branch (2026-12-14, commit a80a3cf) had 52 failing tests; the same 52 fail on release/staging (987f637c), so they are old or environment failures, not new ones. Earlier notes counted only the two Vitest-wrapped Playwright screen tests (`tests/ui/public/public-journeys.test.ts`, `tests/ui/staff/staff-locale.test.ts`), which fail where the Playwright browsers are not installed.
- **Cause:** not yet sorted test by test.
- **Regression guard:** compare a branch's failing list with release/staging's before calling a failure new. One failure was only on the demo branch: `tests/e2e/analytics-settings.spec.ts` (tier plan step 2) timed out clicking a profile link made inert by a layer an earlier tap opened; the spec now closes any open layer and fires the click on the link itself (2026-12-14).

## Staff "invitation recorded, email delivery unconfirmed" message shows on local runs

- **Status:** Expected on local runs (reported 2026-12-20). Local-only; not fixed on purpose.
- **Symptom:** Creating a business with an owner email in the staff app (`business-directory.tsx`) ends with "Business and page created; the invitation is recorded, but email delivery is unconfirmed. Retry to send it." The business, page and invitation are saved.
- **Cause:** `npm run dev:staff` and the E2E launchers set no `RESEND_API_KEY` or `RESEND_FROM`, so the invitation outbox (`domain/invitation-delivery.ts`) never reaches `sent`, and the staff screen shows this message for any status other than `sent`. The staging and production Workers have the Resend settings.
- **Workaround:** None needed locally; carry on as the owner with the invitation link template (`OWNER_INVITATION_URL_TEMPLATE`) or a seeded membership.
