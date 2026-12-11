# NexTap Cloudflare rebuild: Claude Code notes

General rules live in the user's global `~/.claude/CLAUDE.md`. Repository rules (shared with Codex) are imported here:

@AGENTS.md

## Claude-specific project notes

- Continuing orchestration: read `docs/runbooks/CLAUDE_ORCHESTRATOR_HANDOFF.md` (state, decisions, delegation relay flags, next steps). Keep it current when a work stream ends.
- Tests: TEMP/TMP on `E:\nextap-tmp` (never `C:`), use `npm.cmd`/`npx.cmd`. Full gate: `npm.cmd run check:all`. One Playwright E2E run at a time (ports 4193/4194). Codex runs cannot execute Vitest here (EPERM); run tests yourself.
- Public page design and motion reference (owner decision 2026-12-11): the live demo, meaning the customer page on branch `claude/project-thread-yl8kz5` (`workers/phase1-foundation/public/profile-assets/site/`). It is also the Phase 2 scope. Never drop or re-time an animation it has. The older `F:\projects\Components\receipt-printer\confirm-bottom-up\index.html` is history (outside the repo, never edit it).
- Never commit: `.agents/`, `.claude/`, `.cursor/`, `.opencode/`, `.gemini/`, `.impeccable/`, `.lavish/`, `.unlazy/`, `.playwright-*`, `.tmp-*`, `.mcp.json`, `*.log`, root screenshots, `tests/ui/**/*.png`, `design_draft.md`, `opencode.json`, `skills-lock.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, and this `CLAUDE.md` unless the user asks. The repo uses `package-lock.json`.
- Committing verified task files in this repo is allowed; pushing is not without asking.
