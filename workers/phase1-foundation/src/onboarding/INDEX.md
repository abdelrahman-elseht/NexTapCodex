# AI onboarding assistant

Purpose: The menu reader and brand assistant for tiers 3 and 4 (AI design 2026-12-19): the AI fills the owner app's existing CSV importer and suggests the page's tone, templates, palettes, buttons and services. Nothing here saves; the owner reviews and saves in the importer and page editor.

Boundary: Models only answer closed questions (the decision model, shared with the bot: `src/bot/models.ts`) or write wording no list holds (the vision text model). Every photo passes the decision model's guard and clarity questions before the vision model sees it; links to social pages are never fetched. HTTP lives in `routes/owner-onboarding.ts`.

Important files: `menu.ts` (photos: one closed-question call each; readable menu pages with prices to the vision model; a PDF's text by patterns; each row reviewed; item photos matched to existing items or to rows read (the menu section first, then the item in it, `bot/item-choice.ts`); a photo is refused only when a bad guard option passes the gate, an unsure guard leaves it `unsure`; `alwaysRead`, for the staff AI check only, sends a photo d1 did not pass to the vision model anyway, marked `read_unsure`), `brand.ts` (tone, language style, templates, palettes, main call to action and services from closed lists, averaged over every input; button wording from a fixed table; short copy only when no input was refused by the guard (an input the guard is unsure of is left out); social links cleaned and returned), `import-rows.ts` (rows in the importer's columns, unsure cells, formula-safe CSV, the PDF text reader), and `models.ts` (the vision text model interface and the unconfigured stand-ins used until keys exist).

Navigation: Parent [source index](../INDEX.md); related [bot index](../bot/INDEX.md).
