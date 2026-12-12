# Documentation guidance gates

OWNS: AGENTS.md, AGENT_MEMORY.md, README.md, GATES.md, docs/**, infra/cloudflare/**

Scope: Keep repository guidance reusable across tasks and route agents to the active, authoritative requirements without stale pointers.

- `npm run check:bundle-budget` measures gzipped staff/owner initial JS/CSS against the checked-in baseline (+10% maximum) and reports the synthetic cover against the PRD limit. The customer page's site JS and CSS are budgeted per file, minified and Brotli, by `npm run check:customer-view`.

- [ ] G1: Root guidance is general, indexed, and task-scoped; it does not impose a project-specific phase sequence or unconditional design-tool workflow.
  CHECK: Review AGENTS.md for relevant documentation routing, existing project patterns, focused verification, and authorization boundaries.
  EXPECT: guidance is reusable and current

- [ ] G2: Active documentation contains no reference to the obsolete implementation prompt, and internal links resolve.
  CHECK: Search Markdown for stale pointers to the retired prompt and run the documentation/link checks.
  EXPECT: no active references; internal links resolve

## Historical handoff audit (superseded)

The following records the prior clean-worktree handoff audit only. Its scope, checks, and phase assertions are superseded by the current repository guidance and applicable product contracts; do not use it as a current execution gate.

- [x] G1 (historical): The checked-out files were documentation and did not include a runtime, application, dependency manifest, or build artifact.
  EVIDENCE: The historical audit's documentation-only check passed for the then-current handoff worktree. This is not a statement about the current checkout.

- [x] G2 (historical): The implementation handoff described its required local and hosted sequence.
  EVIDENCE: The historical handoff check passed before that prompt was retired. This does not establish current product scope or require Figma for unrelated tasks.

- [x] G3 (historical): Internal documentation destinations resolved and target contracts were indexed.
  EVIDENCE: The prior retained-scope docs-index checker passed; its separate link scan checked 52 Markdown files and 298 local links.

- [x] G4 (historical): The original migration worktree remained unchanged by clean-worktree preparation.
  EVIDENCE: All writes at the time targeted the clean worktree; the source worktree was inspected read-only.
