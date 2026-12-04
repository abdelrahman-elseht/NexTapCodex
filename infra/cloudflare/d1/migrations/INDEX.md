# D1 migrations

Purpose: Stores the ordered SQL migration series that creates and evolves the local Phase 1 D1 schema.

Boundary: Migrations are append-only schema changes; application queries, seed fixtures, and runtime recovery scripts live elsewhere.

Important files: `0001_local_phase1_foundation.sql` through `0009_wifi_leads_entitlements.sql`, followed by `0010_invitation_delivery_outbox.sql`.

Navigation: Parent [D1 index](../INDEX.md).
