# Numbers, links, contact, footer and payments

Parent: [live page editor](../INDEX.md). The four screens of docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md "Numbers, links, contact, footer, payments": **Phone and links**, **How customers pay**, **Saved contact** and **Bottom of your page**. They write one list (`contactEntries`) through `withContactEntries` (workers/.../domain/profile-contacts.ts), which also keeps the older fields (`contact`, `actions`, `socialLinks`, `payments`, `vodafoneCash`) equal to the first of each.

- `contact-screen.tsx`: which view is which screen and which page part opens it.
- `numbers-screen.tsx`: the list of numbers and links, or of ways to pay; every add, move and remove saves by itself with Undo.
- `add-screen.tsx`: "Add": one box for a number or a link, the icons in groups, and "Use it for" ticks for a number.
- `entry-screen.tsx`: one entry: value, names, the three places it shows, move and Remove; Save.
- `saved-contact-screen.tsx`: what the customer's phone saves and the notes that go with it; Save.
- `page-bottom-screen.tsx`: the real footer, the big word, the owner's line and the links shown there; Save. The footer logo's window opens from here.
- `number-help.tsx`: the mobile number hint and the "Same as phone" shortcut for a WhatsApp number. Test: tests/ui/owner/contact-number-help.test.tsx.
- `recognise.ts`: pure: what typed or pasted text is. Test: tests/unit/owner-contact-recognise.test.ts.
- `parts.tsx` (frame, icons, row, switch row, leave question) and `use-contact-save.ts` (save and Undo).

Boundary: Drawing the customer page is the Worker's (profile-ui/site); publishing is the bar handed in from `../live-editor-screen.tsx`.
