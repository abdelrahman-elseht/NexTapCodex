# Staff operation panels

This folder owns focused panels rendered by the staff operations route. It does not own route selection or the shared staff API contract.

- `cards.tsx` manages card inventory.
- `slug-review.tsx` records URL request decisions.
- `schedules.tsx` reads and edits schedules.
- `schedule-form.ts` turns the editor's local date and time (or whole days) in the page's time zone into the UTC instants the schedule API stores, and back, so staff never type UTC or an offset.
- `schedule-summary.ts` describes a schedule record in plain words (days and times, dates, offer, cancelled) for the list; display only.
- `media.tsx`, `leads.tsx`, and `invitations.tsx` manage their named operation surfaces.
