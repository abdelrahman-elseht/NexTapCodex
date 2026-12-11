# Claude Code project skills

This folder contains project-local skills Claude Code discovers automatically. Skills copied from the Codex user skill folder keep their supporting references and scripts alongside each `SKILL.md`.

- `accessibility/` — WCAG accessibility audits and fixes.
- `best-practices/` — web security, browser compatibility, and code quality guidance.
- `diagnosing-bugs/` — evidence-led debugging for difficult failures and regressions.
- `playwright-cli/` — browser automation and Playwright workflows.
- `security-audit/` — focused defensive security review.
- `test-guard/` — review of changed tests for value and maintainability.
- `reui/` and `ui-craft/` — project design-system and UI workflows.

Cross-agent delegation is installed at user scope: `claude-delegate` for Codex, `codex-delegate` for Claude Code, and `delegate-setup` for configuring lanes.
