# Shared UI tests

Parent: [tests index](../../INDEX.md). This folder contains tests of reusable shared React components and runtime contracts, including the actual Vite middleware proxy against a local Worker-shaped HTTP server.

- `action-palette-labels.test.tsx`: the action palette's screen-reader title, description and list label follow the app language (Arabic has no English left).
- `screen-error.test.tsx`: in a real browser, a screen whose file fails to load says so, clears on another screen, reloads only from the button, stays put offline and tells a cashier about waiting orders.
