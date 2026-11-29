# NexTap Cloudflare rebuild

This worktree contains the migration contracts and the implementation brief for a fresh Cloudflare build.

1. Copy the [AI handoff prompt](docs/AI_HANDOFF_PROMPT.md) into the implementation session and supply the Figma file.
2. Use the [rebuild plan](docs/REBUILD_EXECUTION_PLAN.md) for the stack, scope, delivery, and evidence requirements.
3. Use the [migration document index](docs/README.md) to look up product contracts, staging checks, and approved decisions.

The build targets local Wrangler development and accepted staging, followed by isolated production-resource provisioning and a synthetic-data deployment of the same release. Do not change production DNS or route customer traffic. Customer-data migration and cutover are follow-up work.
