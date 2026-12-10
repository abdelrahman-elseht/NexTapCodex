# Owner application

Parent: [apps index](../INDEX.md). This directory owns the owner Vite application, workspace shell, shared owner UI and types, and route screens.

- `workspace.tsx`: eager application shell, access flows, navigation, and lazy route composition.
- `screens/`: lazy owner route screens; see [screens index](screens/INDEX.md).
- `ui.tsx`, `types.ts`: shared owner-only presentation helpers and types.
- `pager-devices.ts`: owner Web Push device management; `public/pager-sw.js` displays pager notifications and opens the owner app.
- API, upload, editor, and plan modules: owner-specific client capabilities.
