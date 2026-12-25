# Signing out

What happens to this phone's data when the owner is signed out. Spec: `docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md`.

- `device-data.ts` what is removed, what stays, and the signed-out flag the writers check.
- `phone-only.ts` this phone's orders, and how many the account is not known to hold (compared by order id).
- `sheet.tsx` says so before signing out and offers all of them as a download.
- `use-sign-out.tsx` what every "Sign out" button calls; `words.ts` the "you are still signed in" line.

A new browser store that holds the owner's or a guest's words must be added to `personal` in `device-data.ts`.
The service worker (`public/pager-sw.js`) keeps no order while the signed-out row is in the order store.
