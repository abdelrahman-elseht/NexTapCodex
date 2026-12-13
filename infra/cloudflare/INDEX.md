# Cloudflare infrastructure

Purpose: Documents Cloudflare environments, controls, operations, recovery, and resource snapshots for the worker.

Boundary: This folder documents resources and procedures; application behavior belongs under `workers` and schema files under `d1`.

Important files: `README.md`, `PHASE_1_ENVIRONMENTS.md`, `PHASE_1_CONTROLS.md`, `PHASE_1_OPERATIONS.md`, `PHASE_1_RECOVERY.md`, `PUBLIC_DEMO.md` (open no-sign-in demo setup and risks), `STAGING.md` (real staging: staff behind Cloudflare Access, owners by emailed code once the cost plan is built; what runs and the owner setup steps), `cost-environments.json` (which resource names belong to production, staging, the demo and the cost lab, with each one's monthly limit and the error limit, read by the daily cost check), and `RESOURCE_SNAPSHOT_20261130.md`.

Navigation: Parent [infra index](../INDEX.md); child [d1 index](d1/INDEX.md).
