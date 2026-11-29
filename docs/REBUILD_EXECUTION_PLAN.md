# NexTap Cloudflare rebuild plan

## Release scope

Build the complete Core replacement against the [migration PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md), [stories](specs/USER_ADMIN_STORIES.md), [data model](DATA_MODEL.md), and [staging checklist](PHASE_4_5_STAGING_E2E_CHECKLIST.md). The [index](README.md) links to detailed acceptance cases. Use the historical phase documents for contracts and evidence from their named builds. Build directly in one workstream and run fresh staging acceptance against the replacement.

The release includes business and branch management, staff and invited-owner workflows, drafts and publishing, media, catalogs and cart, schedules, card lifecycle and resolution, manufacturing exports, contact files, analytics, audit, takedown, and recovery. Preserve documented stable URLs, lifecycle and authorization rules, and the Menu integration boundary. Use synthetic data to validate these contracts. The actual source-data export, import, reconciliation, and customer traffic cutover are a separate task.

## Stack

- Run TypeScript on Cloudflare Workers for staff and owner APIs, authorization, publishing, card resolution, and operations. Keep staff and owner hosts, Access applications, secret values, and bindings isolated.
- Use D1 for mutable Core data, private R2 for unpublished media, and immutable storage for verified publication artifacts and public media. Use KV as a bounded lookup cache where the PRD permits it.
- Use React with Vite for the interaction-heavy staff and owner consoles. Serve their compiled assets with the respective Worker. Wrangler runs the same entry points, assets, and binding interfaces locally and in staging with local equivalents for D1, R2, and KV.
- Generate public profiles from a validated business snapshot at publication time. Ship complete HTML/CSS and feature-scoped JavaScript as static assets on the approved Pages/CDN and R2 paths. Warm profile reads bypass Worker execution, D1, KV, and the application origin. Keep core content and primary actions usable before scripts load.
- Start with rendering that runs in the publisher. Astro is a valid option for build-time rendering and focused interactive islands. Choose it if it shares components with factory preview and emits static output without a request-time framework runtime. React/Vite or another build tool may also fit. Decide during implementation by verifying integration and measuring profile/catalog performance. [Astro islands](https://docs.astro.build/en/concepts/islands/)
- Follow the supplied [Figma file](https://www.figma.com/design/0HPnzC9PmtnTyIUxDrybOB/NexTap) exactly for the demo designs. The staff dashboard is the factory for producing matching profiles from each business's saved data. Use the same templates for preview and publication.

## Mobile and cache acceptance

Preserve the PRD limits of 15 KB compressed profile HTML, 15 requests through LCP with no third-party requests in that window, and a tested mobile cover derivative of at most 35 KB. Measure p75 cold LCP at or below 5 seconds, warm LCP at or below 3 seconds, and static-path TTFB at or below 500 ms. Apply the catalog budgets and low-end Android checks in the [Phase 4.5 specification](specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md).

Use prepared responsive derivatives, explicit image dimensions, and prioritized first-viewport media. Defer non-critical JavaScript and below-fold assets. Retain long immutable cache policies for hashed assets, explicit freshness and invalidation for mutable routes, and the published-version rollback contract. Verify with repeated 390×844 Slow 3G and 4× CPU runs and a low-end Android device. Record bytes, requests, timings, cache conditions, and positive-control evidence for the static route. See the [testing guide](TESTING.md).

## Execution

1. Confirm account identity, resource ownership, and dev/staging isolation. Set up reproducible Wrangler entry points and bindings, D1 migrations, test fixtures, Access, assets, and deployment configuration. Check inventory live before reusing or creating resources.
2. Implement the product workflows and publication system against the linked contracts. Exercise real runtime bindings locally, including authorization deny cases, retries, stale revisions, and partial-failure recovery. Connect the consoles, factory preview, and public output to the same domain and publication contracts.
3. Deploy the integrated application to isolated staging and complete story and browser acceptance, mobile performance, direct static delivery, and operational recovery. Prove staging backup/restore, publication rollback, alias stability, and takedown. Include evidence for Access, media privacy, domain isolation, and product journeys with synthetic fixtures.
4. Provision production. After staging acceptance, create or select dedicated production Workers, D1, R2, KV, Pages, Access, and secrets following live account inventory and isolation checks. Deploy the same accepted versioned build with synthetic fixtures behind Access or unrouted preview endpoints. Keep production public DNS and customer traffic unchanged. Do not access Supabase or migrate customer data. Data import, reconciliation, and traffic cutover remain a follow-up task.

## Cloudflare access

The authenticated Cloudflare MCP plugin and Wrangler OAuth were available during handoff preparation. Reconfirm the account in the plugin and with `wrangler whoami`. Use MCP for Cloudflare resource API operations and Wrangler for local development, type generation, builds, and Worker deployment. The [resource snapshot](../infra/cloudflare/RESOURCE_SNAPSHOT_20261130.md) records verified inventory and OAuth scopes.

Wrangler reports write scopes for Workers, D1, KV, Pages, and Secrets Store. It has no verified R2, Access Apps and Policies, or Account API Tokens write scope. Verify plugin scopes for each operation. If the authenticated identity cannot create a required resource or API token, tell the owner which write permission is missing and have them create an account-scoped API token with full read/write access to the Cloudflare services used by this rebuild. Place it directly in the runtime protected secret store as CLOUDFLARE_API_TOKEN. Never use a Global API Key. Keep token values out of Git, handoff text, tool output, and screenshots. [Cloudflare API token setup](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)

## Production configuration and evidence

Promote the accepted release version and generated application assets from staging. Provision and deploy dedicated production resources using the same build and deployment procedure. Keep environment-specific resource IDs, hostnames, Access audiences, and secret values in deployment configuration so no source change or different frontend build is needed. Use synthetic records for production smoke tests behind Access or unrouted preview endpoints. Document secret names and value formats with placeholders. Record resource IDs and deployment evidence without secrets. Never attach public DNS or route customer traffic. [Wrangler environments](https://developers.cloudflare.com/workers/wrangler/environments/)

Report staging and production resource identities and URLs, deployed version and release checksum, test commands and outcomes, Figma screenshots, profile/catalog device results, and backup/restore/rollback proof. State that production contains only synthetic data and receives no customer traffic. List any exact external dependency that remains open.
