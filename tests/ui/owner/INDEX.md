# Owner UI tests

Parent: [UI test index](../INDEX.md). This folder owns focused owner browser-side boundary tests for owner feature transport and screen behavior.

It excludes Worker route/domain acceptance, shared runtime tests, and cross-role browser journeys owned by the integration suite.
- `live-editor-contract.test.ts`: bridge message parsing, sparse draft normalization, offer form conversion, and publish issue mapping for the live editor.
- `counter-ring-host.test.tsx`: counter mode screens (paused bar after reopening, full-screen ring with one button, order list after silencing, Arabic words).
- `loyalty-settings.test.ts`: Loyalty stamps screen input rules (leading zeros, Arabic digits, number ranges, 4 to 6 digit PINs).
