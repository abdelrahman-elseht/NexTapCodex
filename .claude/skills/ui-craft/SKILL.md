---
name: ui-craft
description: "Use for UI design and implementation work in this project. Routes to the maintained project UI Craft guidance for building, reviewing, polishing, auditing, responsive work, motion, and design systems."
argument-hint: "[action] [target]"
---

# Project UI Craft router

The full UI Craft skill set is maintained in `.agents/skills/`. Read the source skill file before applying it so its references resolve from the maintained skill folder.

- For broad UI design or implementation, read `.agents/skills/ui-craft/SKILL.md`.
- For a focused pass, read the matching `.agents/skills/<skill-name>/SKILL.md` (for example `adapt`, `audit`, `craft`, `harden`, `polish`, `redesign`, or `typeset`). All 31 installed project UI Craft skills are available in this source directory.
- For a new screen, follow the `shape` or `sddesign` skill when the brief needs structure; follow `craft` when the desired outcome and composition are already clear.
- For any React/shadcn/ReUI surface, also follow `.claude/skills/reui/SKILL.md`. ReUI's installed components and tokens take precedence over general UI Craft styling guidance.

Apply only the focused guidance relevant to the request. Do not load every skill or reference file at once. Keep the task's requested scope and the repository's `AGENTS.md` instructions authoritative.

The skill sources use slash-command names such as `/craft` to refer to their workflows. In Claude Code, invoke the `/ui-craft` entry point or describe the focused pass in natural language; then load the matching source skill from `.agents/skills/`.
