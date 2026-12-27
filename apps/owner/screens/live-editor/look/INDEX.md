# Page style and words

Parent: [live editor](../INDEX.md). This folder owns "Page style and words" and the screens behind its five rows (routes `?view=look`, `style`, `language`, `words`, `messages`, `zone`; design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`). Each change saves by itself or on Done, with Undo. Excludes saving itself (`../use-profile-draft.ts`), the Publish bar and the guest page.

- `look-screens.tsx`: which screen is open, and the Undo they share. `look-home.tsx`: the page on top and the five rows.
- `style-screen.tsx` (loaded when opened) with `use-style-choice.ts` and `style-copy.ts`: setup's style screen without its steps, "Use this style", locked once chosen.
- `language-screen.tsx`: Arabic, English or both, and the parts with no text in the other language.
- `words-screen.tsx`, `words-list.ts`: the 29 renamable words in four tabs. `words-picture.tsx`, `word-places.ts`: the page above them, on the word's tab, marked, changing as it is typed.
- `messages-screen.tsx`, `order-lines.ts`: the order message as it arrives, each part someone reads pressable (the dine-in and service words are not shown; the saved ones are kept). `card-message-screen.tsx`: the card button for all cards.
- `zone-screen.tsx`, `zones.ts`: the time zone by city.
- `frame.tsx`, `line-fields.tsx`, `use-line-box.ts`, `use-saved-change.ts`, `words-store.ts`: the frame, the word boxes and saving.
