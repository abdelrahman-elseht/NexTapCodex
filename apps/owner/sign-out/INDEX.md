# Signing out

What happens to this phone's data when the owner is signed out. Spec: `docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md`.

- `device-data.ts` what is removed, what stays, and the signed-out flag the writers check.
- `phone-only.ts` the orders only this phone has.
- `sheet.tsx` says so before signing out and offers the download.
- `use-sign-out.tsx` what every "Sign out" button calls.

A new browser store that holds the owner's or a guest's words must be added to `personal` in `device-data.ts`.
The service worker (`public/pager-sw.js`) keeps no order while the signed-out row is in the order store.
