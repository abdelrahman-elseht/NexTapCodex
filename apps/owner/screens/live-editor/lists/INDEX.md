# Lists on the page

Parent: [live editor](../INDEX.md). This folder owns the screens of the four lists on the guest page: Services, Reviews, Locations and Questions (routes `?view=services|reviews|branches|faq`; design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`). It excludes the card fields ([editors](../editors/INDEX.md)), the picture itself ([picture](../picture/INDEX.md)), saving the draft and publishing.

- `list-screen.tsx`: the picture, the rows, "Add", and the card opened in place with move, remove and Done.
- `card-language.tsx`: the open card's words in the page's second language, behind the English | العربية switch.
- `use-list.ts`: the open card, saving by itself (a new card once it has what it needs), move, remove and Undo for the last one.
- `list-kinds.ts`: what differs between the four lists: words, the part of the page, the line under each row.
- `list-picture.ts`: shows the open card in the picture: slid to it, turned to its back, or the question opened.
