# Security modules

Purpose: Contains identity, tenant, capability, authorization, invitation, logging, and redaction helpers used at runtime boundaries.

Boundary: Shared identity and authorization helpers live here, while routes apply route-specific capability and business/page scope checks. Route presentation and domain persistence remain in their respective modules.

Important files: `identity.ts`, `tenant.ts`, `capabilities.ts`, `authorization.ts`, `invitations.ts`, `invitation-tokens.ts` (opaque token generation and hashing), `request-guards.ts` (no framing by other sites, no cross-site writes to /admin and /owner), `owner-sign-in.ts` (emailed sign-in codes with their limits, and owner sessions: who may get a code, code checks, session cookies and sign-out), `logger.ts`, and `redaction.ts`.

Navigation: Parent [source index](../INDEX.md); related [routes index](../routes/INDEX.md); repository map [FOLDERS_INDEX.md](../../../../FOLDERS_INDEX.md).
