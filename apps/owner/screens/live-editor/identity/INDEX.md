# Name, logo and cover

Parent: [live editor](../INDEX.md). This folder owns the screen where the top of the page is changed (route `?view=identity`; design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`). Excludes saving, publishing and the guest page.

- `identity-screen.tsx`: the rows that open in place (cover, logo, name, location, rating; open or closed only without hours; page language), saving each change by itself, "Saved" and Undo for the last one.
- `top-picture.tsx`: the live picture of the top of the page, drawn in the browser (`../../onboarding/browser-preview.ts`), its marked and pressable parts and the upload bar.
- `picture-html.ts`: the drawn page cut after its hero, without the intro or any script but the one for "Open now"; updating it without a reload.
- `typed-rating.ts`: the one rating box, 1 to 5 with one decimal, empty hides it.
