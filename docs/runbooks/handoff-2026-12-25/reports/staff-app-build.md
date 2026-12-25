# NexTap staff app: handover (2026-12-25, about 19:05 Cairo)

Repo NexTapCodex, branch `claude/uiux-refactoring`. Public repo: commit author AND committer `NexTap <dev@nextap.invalid>`, no AI names or session links; check `git log --format=fuller` before pushing. No PR, merge or deploy unless the owner asks. No migration or remote change without asking. Owner writes Egyptian Arabic; reply in simple, short English.

Task list and picks: `docs/specs/ui-refactor/TASKS.md` section 8. Findings (S1, S2...): `docs/specs/ui-refactor/inventory/staffapp.md`. Task ids (S-1) and finding ids (S30) are different things.

## Pushed (nothing of mine is left uncommitted)

| Commit | What |
|---|---|
| 24bb8144 | Plain bugs: codes shown as words, lost "saved" lines, Load more, typed text, long names, publish wording (S-8 part, S-11, S-12, S-15 old-link line, S-16, S-17) |
| 83987b5a, 8e5fd1f7 | Owner Home says "turned off" for a hidden page, also during a planned closing |
| aed9bf63, e7aa4b5b | Pick + build: ask before closing or opening a page (`screens/page-availability.tsx`) |
| 15acc6a3, 8b4e1ab0 | Pick + build: add a missing main page from the business screen (S-3, `screens/missing-main-page.tsx`) |
| abbda665, 53199e46 | Pick + build: Approve / Reject on each new-address request |
| 6e482044, 6a01980c, 44aa3b69 | Pick + build: ask before publish planned change, archive colours, assign card (`screens/confirm-sheet.tsx`) |
| 7594ce11 | (22:43 Cairo) Subtitle for the address requests screen, EN and AR; `tests/ui/shared/arabic-screens.test.tsx` passes (6 tests) |

S-1 and S-3 are done. A staff app test ran after these: the double-press and wording bugs it found are **open work**; read its report before new work.

The card sheet shows the page name only when a listed card already opens that page, else the page ID (no added request). The approved picture showed the name.

## Order agreed with the coordinator

1. S-4, S-9, S-2, S-6, S-5
2. Then S-7, S-10, rest of S-8
3. Skipped: S-13 (new screen, most new reads), S-14 undo (big), S-15 (new data), N-8 (more reads)

Each visible change: draw EN + AR, one screen at a time, at most two options + a recommendation, owner picks, write the pick in TASKS.md the same day, then build; a separate session tests. Draw 2 or 3 items together so the owner picks in one sitting. Nothing below is drawn or picked yet. Ideas are mine and not approved; cost notes are estimates from reading code.

All paths are under `apps/staff/features/`.

## First group

**S-4 Failed publish** (`screens/profile-factory.tsx`, `staff-error-words.ts`; Recovery in `screens/operations.tsx`)
- Today: the failure appears in a box far below **Publish saved draft**. The words are now plain (24bb8144) and the button can be pressed again. Support & recovery is read-only.
- Idea: show the failure right by the button with **Try again**; each Recovery row links to its page. No new data. Check which ids the recovery rows carry. Whether publishing again repairs every failure is not checked (medium risk).

**S-9 Grey buttons with no reason** (`business-directory.tsx` create, `screens/business-lifecycle.tsx` archive, `screens/staff-access.tsx` save role, `screens/operations/schedules.tsx` save draft, `screens/operations/slug-review.tsx` confirm)
- Idea: one short line under the button saying what is missing. Words only, no data or cost.

**S-2 Plan change** (`plan-tier.tsx`)
- Today: saving republishes live pages at once; small text says so, nothing asks.
- Idea: reuse `ConfirmSheet`: "Live pages change now", **Change the plan** / **Not now**. No cost.

**S-6 Business list** (`business-directory.tsx`)
- Today: the full create form sits under the list; "New business" only scrolls to it.
- Idea: list only; **New business** opens the form in a sheet. No cost.

**S-5 Overview** (`screens/workspace-overview.tsx`, `screens/business-settings.tsx`)
- Today: Overview repeats all of Settings (about 2,800 px).
- Idea: Overview shows the pages, their state and the missing-page button; everything else stays in Settings only. No cost, maybe fewer requests. Keep every action reachable.

## Second group

**S-7 Planned changes form** (`screens/operations/schedules.tsx`)
- Today: the form is always open under the records; "New schedule" is a heading.
- Idea: a **New planned change** button; the form opens on press or on Edit. No cost. Update the e2e spec `tests/e2e/staff-operations.spec.ts`.

**S-10 No rights** (create forms; rights in `workers/phase1-foundation/src/security/capabilities.ts`)
- Today: an auditor fills a full form and then reads "forbidden".
- Idea: hide or lock forms the role cannot use. I found no "who am I" read in the staff app, so the role has to be sent to it: a field on an existing response or one small request. No database change.

**S-8 rest** (`screens/operations/cards.tsx`, `screens/operations/leads.tsx`)
- Today: card rows lead with raw batch codes; assigning needs a typed card ID, page ID and revision; lead filters and labels show raw form keys and a form ID.
- Idea: page picker by name, fill revision and card ID silently, serial smaller. The picker reads the page list (`staffApi.overview`): one added request, so tell the owner.

## Skipped

**S-13** No list of businesses needing help (failed publish, expired invite, waiting request). Would need a new screen (owner's yes) and new reads.
**S-14** Audit log has no filter or undo (`screens/operations.tsx`); a turned-off card has no "turn on" button. The card part is cheap: the server route `.../cards/:cardId/state` already accepts `inactive` for a disabled card that has a page (it clears the page; then assign it again), so only a button is needed. Not tried. A lost card could be brought back by mistake. Filtering the loaded entries costs nothing. Undo is large.
**S-15** No delivered state for invitations (`screens/operations/invitations.tsx`). Needs new data, probably a migration and email events.
**N-8** Staff Analytics gives one total per business with three buttons (`screens/operations/analytics.tsx`, inventory/analytics.md A3-F3, A3-F7). More reads; not looked at closely.

Also seen, not fixed: `apps/shared/offer-fields.tsx` dropdowns show raw codes.

## Running it

- Worker: `PLAYWRIGHT_RUN_ID=x NEXTAP_E2E_STATE_DIR=/tmp/x node tests/e2e/start-local-worker.mjs` (port 8787). Staff app: `NEXTAP_LOCAL_BROWSER_IDENTITY=staff node node_modules/vite/bin/vite.js --config apps/staff/vite.config.ts --host 127.0.0.1 --port 4193 --strictPort`. Header `x-local-test-staff: test-admin`; language in localStorage `nextap-staff-locale`; business `biz-test-001`, page `page-test-001`.
- Cloud browser: never `playwright install`; point `PLAYWRIGHT_BROWSERS_PATH` at a folder linking build 1255 names to the installed 1243.
- Tests: `npx vitest run tests/ui/staff` (21 files, 92 pass). E2E: `npx playwright test -c tests/e2e/playwright.config.ts <name> --trace off --workers=1`, then restore `tests/e2e/.playwright-mcp`. `staff-operations` passes. `staff-directory` (language switch) and `staff-full-journey` (timeout) failed before this work and were not repaired; the full e2e set was not rerun after these builds.

## Drawings

Pictures: `../PICTURES.md`, staff app. Scripts: `../tools/drawing/` (`draw-takedown`, `draw-nopage`, `draw-address`, `draw-ask`, `parts.mjs`) and `../tools/testing/staff/check-ask.cjs.txt`.
