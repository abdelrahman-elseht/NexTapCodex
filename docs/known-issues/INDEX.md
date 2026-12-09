# Known Issues

Parent: [docs folder index](../INDEX.md). This index defines the boundary for `docs/known-issues`.

This directory records open or recurring Cloudflare rebuild issues, their verified causes, fixes, and regression evidence. The high-level issue index is [docs/KNOWN_ISSUES.md](../KNOWN_ISSUES.md).

- [Cloudflare setup, provisioning, bindings, and environment failures](cloudflare-setup.md) — Cloudflare runtime and publication recovery issues, including the delayed catalog repair race and the scheduled handler that the local cron trigger could not reach (500).
- [Owner-service authorization, schedules, and recovery issues](owner-service.md) — local invitation delivery configuration and fresh-profile publish guidance, owner-service capabilities, schedule workflows (offers that never activated, offers not created or shown), business type and order types, catalog editing, publication behavior, catalog product photos returning 404 and Publish skipping catalog changes, and new pages missing owner module assignments, invited owners refused by revision fences, and new-business invitations returning revision_conflict, catalog products with options refused on save (option shape mismatch, raw error codes), new products from example menu sections refused with invalid_catalog_category.
- [Public profile rendering and runtime issues](public-profile-rendering.md) — WhatsApp inquiry rejected for options and receipt lost on redirect, item window unstyled outside `.page` tokens, Arabic money digit order, preloader skipped on slow loads, cart Edit label race, receipt subtitle, published catalog tab showing "[object Promise]" for an empty menu, cart lines overlapping the order-type pill not painting on the live page, Wi-Fi visitor fields missing from preview and publication, and bundle offer buttons not adding an order line.
- [Local tooling and agent sandbox issues](local-tooling.md) — Codex Windows elevated-sandbox failure when `node_repl.exe` is locked, Vitest D1 timeouts when the OS temp folder is on a busy hard disk, and mojibake in localized strings from Windows PowerShell encoding, and colourless owner/staff apps from missing shadcn theme tokens.

This folder excludes general product specifications and transient logs; link new issue records here only when they have a verified cause, fix, or regression record.
