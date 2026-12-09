# NexTap Cloudflare rebuild

This repository contains the NexTap Cloudflare implementation and its product and operational contracts. Start with [FOLDERS_INDEX.md](FOLDERS_INDEX.md) for navigation and consult the [rebuild plan](docs/REBUILD_EXECUTION_PLAN.md) when working on the rebuild.

Use the active product requirements, stories, data model, Codebook, and relevant phase specification as the behavior and acceptance sources for each task. The rebuild plan defines the current execution sequence and release boundaries. See [docs/README.md](docs/README.md) for documentation navigation.

For shared local browser development, run `npm run dev:staff` to start the local Worker and staff app with the explicit local staff test identity, then run `npm run dev:owner` in another terminal to open the owner app against the same Worker and D1 database. This path enables local test auth only in the local Worker launcher; normal `npm run dev` remains fail-closed. `npm run dev:owner-demo` remains an isolated owner demo; see [Cloudflare local development notes](infra/cloudflare/README.md#local-browser-development).
