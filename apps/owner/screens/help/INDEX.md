# How to use (Help home and topic pages)

Parent: [screens](../INDEX.md). Routes `help` and `help/<topic id>`, one lazy chunk. Words and rules live in [`help/`](../../help/INDEX.md); designs in [docs/designs/help-and-lessons](../../../../docs/designs/help-and-lessons/INDEX.md).

- `index.tsx`: reads what is needed, picks home or topic, sends old addresses on, focuses the heading of each new page.
- `home.tsx`: search and results, the screen pictures, "I want to...", common questions, contact. `?screen=`, `?all=jobs|screens`, `?q=`. After an address that named a topic this business does not have, one quiet line says so.
- `topic.tsx`: one step at a time, what can go wrong, "Show me in the app".
- `context.ts`: plan, stamps and delivery reads. `address.ts`: `#<topic id>`, `#cashier`, `#owner` and `?for=<topic id>` (what page headers linked to before their tour came first).
- `counter.tsx`: Help on the cashier phone, at `/owner/help` inside cashier mode, its own lazy chunk: one searchable list of the cashier's topics and the same topic page, with no link to the owner's screens and no contact button.
- `parts.tsx` (picture slot, rows, back, contact, own device first), `words.ts`.

A picture ([`help/pictures/`](../../help/pictures/INDEX.md)) keeps its place while it loads; a step without one, or one that fails to load, shows no box. The app's round + button is not drawn on these pages (`workspace.tsx`).
