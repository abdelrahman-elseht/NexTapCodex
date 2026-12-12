# Owner application

Parent: [apps index](../INDEX.md). This directory owns the owner Vite application, workspace shell, shared owner UI and types, and route screens.

- `workspace.tsx`: eager application shell, access flows, navigation, and lazy route composition. On a phone the business and page names take their own line above the controls.
- `quick-actions.tsx`: the Quick actions menu; a button in the context bar on wider screens and a floating round button on phones (under 768 px). Lists Pager devices first on a page that runs the pager.
- `screens/`: lazy owner route screens; see [screens index](screens/INDEX.md).
- `ui.tsx`, `types.ts`: shared owner-only presentation helpers and types.
- `pager-devices.ts`: owner Web Push device management; `public/pager-sw.js` displays pager notifications in the phone's language (Arabic or English); a tap opens that order on its page in the owner app without a new sign-in. `screens/pager-order.tsx` reads the order from the address (`#order=`) and shows it only to a signed-in owner with access to the page. The Pager devices screen shows on each branch page, or on the main page of a business with no branches.
- `app-update.tsx` and `precache-plugin.ts`: the built app keeps its content-hashed JS/CSS on the phone. The build writes the file list into `pager-sw.js` (the same worker and `/owner/` scope as the pager, so pushes keep working); the app registers it 3 s after load, later opens read those files from the phone, and `index.html`, API calls and the photo encoders always go to the network. A new version waits until the owner taps **Update** on the banner (English/Arabic), then the app reloads once. `vite dev` registers nothing extra; `npm run dev:owner-built` serves the built app on port 5174 to test this on a phone.
- `public/manifest.webmanifest` and `public/icon-*.png`, `public/apple-touch-icon.png`: let the owner app be added to a phone's home screen, which iPhones need before they deliver pager notifications.
- API, upload, editor, and plan modules: owner-specific client capabilities.
