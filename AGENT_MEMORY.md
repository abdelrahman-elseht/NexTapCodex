# Agent Memory

Last curated: 2026-11-12

This is a compact pointer file for durable project facts. Current source, `AGENTS.md`, accepted PRDs, code, and tests take precedence if anything here is stale.

## Current Product State

- NexTap Core is a Next.js App Router modular monolith using Supabase Auth, Postgres/RPC/RLS, and Storage, hosted through Vercel. See [Architecture](docs/ARCHITECTURE.md) and [Tech Stack](docs/TECH_STACK.md).
- Cloudflare delivery and the Supabase exit are planned, not implemented. The target contract and phase gates are in [Landing Delivery PRD](docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md).
- The Menu & Ordering app is separate. Core publishes a menu availability/link contract and must not depend on its database or Worker.
- Public business slugs and card tokens are durable external contracts; QR/NFC URLs need compatibility evidence before any cutover.
- Internal NexTap staff administer pages; business-owner self-service is not part of the current product contract.

## Engineering Sources

- [CODEBOOK.md](CODEBOOK.md): shared NexTap terminology and invariants.
- [docs/TESTING.md](docs/TESTING.md): adaptive checks, story selectors, and current-vs-target test routing.
- [docs/COMPONENTS.md](docs/COMPONENTS.md): curated stable shared interfaces.
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md): current Supabase references and proposed D1 logical target.
- [docs/specs/USER_ADMIN_STORIES.md](docs/specs/USER_ADMIN_STORIES.md): stable user/admin/manufacturing story IDs and coverage state.
- [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md): verified errors, causes, fixes, and regression guards.
- [docs/specs/NEXTAP_ENGINEERING_FOUNDATION_PRD.md](docs/specs/NEXTAP_ENGINEERING_FOUNDATION_PRD.md): foundation deliverables and acceptance gates.

## Operational Facts

- Node baseline is `22.23.5`; `e2e@0.18.0` and `@e2e-dev/web@0.13.0` require Node `^22.22.3 || >=24.8.0`.
- Local `e2e list` loads `e2e.config.ts`, which validates Supabase test settings even though it does not start the application. Use test-only values; never production credentials for discovery.
- Mutation E2E requires explicit isolation and runtime guards; tags alone do not make a test safe.
- `gpt-6.1-terra` at low reasoning is requested for agent-driven E2E, but provider/model/effort support remains unverified. Deterministic E2E must remain usable without it.
- Record new reusable errors or blockers in `docs/KNOWN_ISSUES.md`. If a cause is uncertain, label it unconfirmed.
