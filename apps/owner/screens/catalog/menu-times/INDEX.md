# Menu times

The owner's page of menu times (types and limits: `workers/phase1-foundation/src/domain/menu-times.ts`; the one on/off rule is `public/profile-assets/site/menu-times.js`, never a second one). Read-only without Pro, a locked note below tier 3. The page and each window have a "?" with their own tour (`../../../help/topics/sub-tours.ts`); with a row open the page's tour explains that row.

- `page.tsx` (loaded through `lazy.tsx`): what guests see, the warnings, the "Normal days / dated days" switch, the bar, the rows and the windows.
- `served-sheet.tsx` (loaded through `lazy.tsx`): an item's "When is this served?" window on the Products list: the same as its categories, all day or its own times, and New time when there are none. It saves nothing itself.
- `time-row.tsx`: one time's row; opened: hours, days, sections, name and dates, Delete.
- `time-sheet.tsx`: the New time window (ready-made times, then the form), also used to change a name and dates. It returns a time and saves nothing.
- Special menus (a time that is the only menu while it runs, a whole day, or one usual items are on too: `menus.ts` `isMenu`), through the bot's own functions (`workers/phase1-foundation/src/domain/special-menu-*.ts`), so both make the same menu:
  - `menu-sheet.tsx`: the occasions the Special menu button opens, then the window in two steps (when it runs, then its items); also to change one or use one again (saved even with nothing changed: a weekly one runs again from now, one of an occasion on its next dates, and any other asks for new dates). `menu-form.ts`: its answers, and the menu they become.
  - `menu-row.tsx`: a menu's row (Change or Use again, leave out its next time, End now, Delete) and the line of a date left out, with Bring it back. `menus.ts`: what each of those does.
  - `what-runs.tsx`: what guests see today and in the next two weeks. `menu-words.ts`: the words of all of it.
  - A `skip-` time (`isSkip`) is never listed: the menu it stops says the dates.
- `new-buttons.tsx`: New time and Special menu, side by side in the bar of the Products screen, for a plan that may change menu times; the address says which window is open.
- `time-fields.tsx`: From and To, the day boxes and the tick boxes. `words.ts`: names, hours, days and dates in both languages.
- `day-bar.tsx`: the bar, in logical positions so Arabic reads right to left. `day.ts`: opening hours by day, the bar's ends, the views, the empty-hour and outside-hours checks.
- `delete-time.tsx`: the question before deleting. `model.ts`: what each press does to the draft, and the ready-made times.
