# Name, logo and cover

Parent: [live editor](../INDEX.md). This folder owns the screen where the top of the page is changed (route `?view=identity`; design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`). Excludes the live picture ([picture](../picture/INDEX.md)), saving, publishing and the guest page.

- `identity-screen.tsx`: the rows that open in place (cover, logo, name, location, rating; open or closed only without hours), saving each change by itself, "Saved" and Undo for the last one; when guests see two languages, an English | العربية switch for the name, location and status (which languages the page has is on [look](../look/INDEX.md)).
- `typed-rating.ts`: the one rating box, 1 to 5 with one decimal, empty hides it.
