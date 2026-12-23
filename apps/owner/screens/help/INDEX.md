# How to use (Help home and topic pages)

Parent: [screens](../INDEX.md). Routes `help` and `help/<topic id>`, one lazy chunk. Words and rules live in [`help/`](../../help/INDEX.md); designs in [docs/designs/help-and-lessons](../../../../docs/designs/help-and-lessons/INDEX.md).

- `index.tsx`: reads what is needed, picks home or topic, sends old addresses on, focuses the heading of each new page.
- `home.tsx`: search and results, the screen pictures, "I want to...", common questions, contact. `?screen=`, `?all=jobs|screens`, `?q=`.
- `topic.tsx`: one step at a time, what can go wrong, "Show me in the app".
- `context.ts`: plan, stamps and delivery reads. `address.ts`: `#<topic id>`, `#cashier`, `#owner` and `?for=<topic id>` (a page header's "How to do this").
- `parts.tsx` (picture slot, rows, back, contact, own device first), `words.ts`.

The picture slot draws a light placeholder of the screenshot's size until the pictures exist (spec slice 4).
