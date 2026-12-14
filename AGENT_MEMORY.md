# Agent memory

Current implementation and accepted behavior are described by the active plan, product contracts, and traceability record. For a task, start with the repository indexes and read only the governing sources relevant to its scope.

Current implementation plan: docs/REBUILD_EXECUTION_PLAN.md
Product and acceptance sources: docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md, docs/specs/USER_ADMIN_STORIES.md, docs/DATA_MODEL.md, CODEBOOK.md, and relevant phase specifications.
Traceability: docs/implementation/TRACEABILITY.md.

## Owner's working rules (Sara, 2026-12-14)

- Reply to the owner in English, short.
- Cloudflare reads: the Cloudflare connector is fine for read-only checks (for example counting rows on staging). Anything that writes, and anything that must be on record (the restore drill, the nightly totals check for the plan), runs as a GitHub workflow job with the environment's secret ([RELEASE.md](infra/cloudflare/RELEASE.md)): on the demo branch for the demo, by a PR into `release/staging` that the owner merges for staging. Never `production.yml`.
- Cloudflare keys live only as GitHub environment secrets; never ask for one or put one in chat.
