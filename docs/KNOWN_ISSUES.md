# Known Issues and Regression Guards

## Setup and validation pitfalls

### Fresh checkout has no installed tools

- **Symptom:** `npm run typecheck` exits with `tsc: not found` in a new worktree or clean checkout.
- **Root cause:** Dependencies are not installed; `node_modules` is ignored and is not part of the repository.
- **Solution:** Run `npm ci` from the repository root. It installs the locked dependency versions without changing the lockfile.
- **Guard:** Check that `node_modules/.bin/tsc` exists before treating a missing executable as a source-code failure.

### Publication resolver test exceeds the default timeout

- **Symptom:** `tests/unit/public-publication.test.ts` times out its first test at Vitest's default 5-second limit; the next test may then report a missing mocked RPC result. In this workspace, the first test took about 25 seconds, and all four tests passed with a 30-second timeout.
- **Root cause:** The test's work can exceed the suite's 5-second default in this environment. The follow-on mock failure is not independently established; it may result from the timed-out test continuing while its mocks are reset.
- **Solution:** The two affected tests now use a local 30-second timeout; the rest of the suite retains Vitest's 5-second default. The full suite passed with 289 tests after this targeted adjustment.
- **Guard:** Keep the timeout local to these two tests and observe their duration. If they remain near 25 seconds on a normally provisioned runner, investigate the slow dependency/cache path and fix the test or resolver rather than increasing every test timeout.

### Custom Next.js build directory rewrites generated type references

- **Symptom:** A build using `NEXTAP_BUILD_DIR` changes `tsconfig.json` and `next-env.d.ts` to include the custom build directory's generated types.
- **Root cause:** Next.js updates generated TypeScript references based on the configured build directory.
- **Solution:** Prefer the standard `.next` directory when no concurrent Next.js process needs it. After an isolated custom-directory build, inspect both files and restore only build-generated references to the repository's standard `.next` paths; preserve unrelated edits.
- **Guard:** Run `git diff -- tsconfig.json next-env.d.ts` after custom-directory builds and remove only the temporary generated build output.

### Local Cloudflare variables saved outside the repository

- **Symptom:** The user reports credentials saved, but a repository-local check cannot find `.env.cloudflare.local`.
- **Root cause:** Shell redirection creates the file in the shell's current directory, which may not be the repository root.
- **Solution:** Confirm `pwd` is the repository root before saving, then verify only variable presence and confirm `git check-ignore .env.cloudflare.local` succeeds. Never print credential values as part of verification.
- **Guard:** Use `.env.cloudflare.local` for local Cloudflare secrets; `.env*` is ignored by Git. Use `>>` to append additional entries; `>` replaces the file contents. Prefer a hidden prompt or secret manager so token literals are not stored in shell history.

### E2E runner requires a supported Node 22 patch

- **Symptom:** `npm ci` warns that `e2e` and `@e2e-dev/web` do not support Node `22.22.1`; the E2E CLI exits before loading commands.
- **Root cause:** The installed versions declare Node `^22.22.3 || >=24.8.0`. Node `22.22.1` is below their minimum.
- **Solution:** Use the repository pin `22.23.5` (`nvm use` or the equivalent version manager). This is within the Node 22 line and satisfies both E2E packages without changing application dependencies.
- **Guard:** Keep `.nvmrc`, `package.json` engines, and CI workflow Node versions aligned. Recheck package engine requirements before changing E2E versions; confirm the hosted Vercel runtime separately.

### E2E test listing still loads application configuration

- **Symptom:** `e2e list` exits with `CONFIG_LOAD_FAILED` and reports that `NEXT_PUBLIC_SUPABASE_URL` is invalid, even though listing does not start the application.
- **Root cause:** The local `e2e.config.ts` imports the app's Supabase environment assertion at module load. The runner must load the config to discover test files and tags.
- **Solution:** Provide valid non-production test environment variables (or a local `.env.local`) before invoking `e2e list`; use a disposable/test Supabase URL and publishable key. Do not use production credentials just to list tests.
- **Guard:** Keep test listing config side-effect-free where possible. Never weaken the environment assertion for convenience; make future list/selection commands use explicit test-only config values.

### E2E collection requires a local env file that CI does not create

- **Symptom:** `e2e list` or collection fails with `ENOENT` for `.env.local` before it can select tests.
- **Root cause:** `tests/e2e/contacts-ux.e2e.ts` and `tests/e2e/image-crop.e2e.ts` called `process.loadEnvFile` unconditionally, even though hosted CI injects those variables directly and clean checkouts intentionally omit local secret files.
- **Solution:** Treat `.env.local` as an optional local convenience and catch its absence while allowing runner/CI-provided environment variables to remain available. These two tests now follow that pattern.
- **Guard:** Do not add mandatory local env-file reads at test-module import time; load optional local configuration with a guarded call. Keep environment/project assertions inside the test setup so listing remains safe and mutations remain restricted.

## Managed image uploads

- **Symptom:** The admin image picker rejected AVIF files before upload, and large AVIF files could be rejected by the browser or server even though Sharp can decode them.
- **Root cause:** The picker `accept` attribute, browser header inspection, and server optimizer each maintained separate JPEG/PNG/WebP allowlists. Updating only one layer made the user-visible contract inconsistent.
- **Guard:** AVIF is now listed in the picker and help text, recognized by the bounded ISO-BMFF `ispe` dimension inspection, accepted by Sharp, and covered by real-byte unit tests. The server still verifies bytes, dimensions, animation state, and the 5 MiB limit.
- **When changing formats:** Update all four layers together and add a generated real-image test. Do not trust filename extensions or MIME declarations.

## Wallet USSD actions

- **Symptom:** The Vodafone Cash dialog showed only the amount field and the disabled message; `Open Dialer` and `Copy Full Code` were missing on a deployment where the staging behavior was expected.
- **Root cause:** The controls were behind a build-time `NEXT_PUBLIC_WALLET_USSD_ENABLED === "true"` check. E2E and preview launchers injected an empty value when unset, so the empty value behaved as disabled.
- **Guard:** The shared build resolver treats empty/unset values as enabled in every environment so the released UI cannot silently lose the controls. An explicit `NEXT_PUBLIC_WALLET_USSD_ENABLED=false` remains the kill switch. The enabled E2E test asserts the code, dialer URI, and copy control for Vodafone, Etisalat, and Orange; the wallet unit tests cover normalization and code shape.
- **Safety boundary:** These are sandbox-derived, carrier-unverified formats. The modal must never request a PIN/OTP or claim payment confirmation. Set the explicit flag to `false` if provider validation requires disabling the experimental controls.
