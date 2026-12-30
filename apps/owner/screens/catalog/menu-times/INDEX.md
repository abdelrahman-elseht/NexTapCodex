# Menu times

The owner's page of menu times (types and limits: `workers/phase1-foundation/src/domain/menu-times.ts`; the one on/off rule is `public/profile-assets/site/menu-times.js`, never a second one). Read-only without Pro, a locked note below tier 3.

- `page.tsx` (loaded through `lazy.tsx`): the warnings, the "Normal days / dated days" switch, the bar, the rows and the windows.
- `served-sheet.tsx` (loaded through `lazy.tsx`): an item's "When is this served?" window on the Products list: the same as its categories, all day or its own times, and New time when there are none. It saves nothing itself.
- `time-row.tsx`: one time's row; opened: hours, days, sections, name and dates, Delete.
- `time-sheet.tsx`: the New time window (ready-made times, then the form), also used to change a name and dates. It returns a time and saves nothing.
- `time-fields.tsx`: From and To, the day boxes and the tick boxes. `words.ts`: names, hours, days and dates in both languages.
- `day-bar.tsx`: the bar, in logical positions so Arabic reads right to left. `day.ts`: opening hours by day, the bar's ends, the views, the empty-hour and outside-hours checks.
- `delete-time.tsx`: the question before deleting. `model.ts`: what each press does to the draft, and the ready-made times.
