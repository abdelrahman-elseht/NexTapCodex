# Access turned off

Parent: [owner app](../INDEX.md). What a helper sees when the owner turns off all their access to a page
([spec](../../../docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md), "Access turned off while working").

- `store.ts`: the pages this phone has seen the person hold as a helper, against the latest discovery list (`api.ts` feeds it). No request of its own.
- `panel.tsx`: the clear screen and the "Ask the owner" button. `cover.tsx`: it over an open page, then the bottom bar after "Back to what I typed". The first screen uses the panel too (`screens/access.tsx`).
- `words.ts`: English and Arabic, and the ready WhatsApp message.
