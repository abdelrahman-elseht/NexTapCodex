# Owner core journey prototype

Parent: [docs folder index](../INDEX.md). This index defines the boundary for `docs/owner-core-journey-prototype`.

This folder contains a read-only, in-memory HTML prototype for the business-owner path from branch selection through profile editing and publication.

- `directions.html` compares three reference-led editor layouts side by side, with desktop/mobile preview switching. These are admin layout directions, not customer profile templates.
- `profile-designs.html` demonstrates the one-time approved business-profile design choice shared across branches; later changes are requested from NexTap.
- `index.html` is the interactive owner journey and its three responsive layout directions. Use `?variant=a`, `?variant=b`, or `?variant=c` to open a direction directly.

The prototype demonstrates interaction and responsive UX only. It does not call production services, persist edits, or grant capabilities. Product behavior remains governed by the owner/staff screen specification and implementation contracts.

This folder excludes production UI, worker routes, and persisted fixtures; the HTML files are a local review artifact.
