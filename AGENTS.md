# NexTap Cloudflare rebuild

Start with [the handoff prompt](docs/AI_HANDOFF_PROMPT.md), [the rebuild plan](docs/REBUILD_EXECUTION_PLAN.md), and [the migration document index](docs/README.md). This worktree starts with documentation. Build the complete replacement in Cloudflare from those contracts.

- The handoff and rebuild plan govern current scope, stack, and sequencing. The migration PRD and detailed specifications supply product, security, and acceptance requirements. Dated evidence applies to the recorded deployments.
- Preserve documented product behavior, public URL and card contracts, authorization boundaries, and target data invariants. Use [CODEBOOK.md](CODEBOOK.md) for domain terms.
- Use the same application and Worker entry points with Wrangler locally and on Cloudflare. Deploy and accept staging, then provision isolated production resources and deploy the same accepted release there with synthetic data. Keep application code and build identical. Production gets environment-specific bindings, resource identifiers, credentials, and Access configuration. Do not attach the production public hostname or move customer traffic. Supabase access and customer-data migration are deferred.
- Follow the supplied Figma file exactly. Its business screens are demos. The staff dashboard is the factory that generates matching profiles using each business's saved data.
- Serve published profiles and catalog assets through the static Cloudflare delivery path. Choose JavaScript and frontend tooling to support the design and interactions within the measured mobile performance budgets.
- Use the authenticated Cloudflare MCP and Wrangler. Keep API credentials in the runtime secret store. Verify resource ownership and isolation before reuse.
- Close the current work with staged browser workflows, performance and operational evidence, and a verified production configuration and deployment procedure. Record blockers against the specific missing capability.
