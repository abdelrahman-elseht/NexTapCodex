# Pages first screen

Parent: [live editor](../INDEX.md). The owner Pages route opens on "What do you want to change?" (spec: `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`).

- `page-home.tsx`: the first screen (the page style row while none is chosen, today's news, opening hours, photos, phone and links, everything else, see my page) and the lists behind those rows. Every part of the page has a row; a row opens the part's existing window or the page itself. Parts the plan does not have are left out.
- `part-values.ts`: the line under each row and the "… saved." words.
- `publish-bar.tsx`: under the lists and "See my page": the line about what waits, the one Publish button (only while something waits, and only for someone who may publish), the publish answer, a refused publish with its parts, and the other-phone question.
- `page-view.ts`: which part is open, in the address (`?view=`), so the phone's Back returns to the first screen.
- `pages-route.tsx`: what `workspace.tsx` loads for Pages.
