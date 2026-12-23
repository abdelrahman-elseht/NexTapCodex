# Phase 1 foundation worker

Purpose: Contains the local Phase 1 Cloudflare Worker application, its authored public assets, and source modules.

Boundary: This application owns runtime routes, rendering, domain services, and security modules; deployment resource definitions remain under `infra/cloudflare`.

Important child folders: [public](public/INDEX.md) and [src](src/INDEX.md). Entry points include `src/index.ts`, `src/env.ts`, and `src/profile-templates.ts`.

Navigation: Parent [workers index](../INDEX.md).
