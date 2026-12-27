# Owner Phase 2 integration contracts

Purpose: Verifies owner-only API journeys against migration-backed local D1 and the Worker router.

Boundary: These suites use synthetic identities and content. They cover owner admission, scope, revision fences, and domain integration; they do not establish provider-hosted Access behavior or UI acceptance.

Important files: `owner-draft-routes.test.ts` verifies owner workspace routes; `owner-catalog.test.ts` verifies catalog definitions, typed custom-field values, and tier-gated palette selection; `owner-demo-auth.test.ts` verifies the opt-in fixed-principal local demo boundary; `owner-collaborator-invite-fences.test.ts` verifies that inviting keeps working after the first invite (fresh fences in the response, `stale_revision` for an old fence, the business revision header, and the email-not-set-up answers); `owner-collaborator-invite-denials.test.ts` verifies that only the business's owner can see the team, invite, resend, cancel or change rights, with no write and no email otherwise.
