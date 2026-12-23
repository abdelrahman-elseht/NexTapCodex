# Lesson and tour host

Parent: [Help](../INDEX.md). Everything here except `engine.ts` needs a browser to run fully.

- `engine.ts`: pure state machine (no React, no DOM): events in, next state out, and `view` for what the bubble says. A `done` step also completes on `offline` (published, but the page never was); the Done sheet then says to publish the page (`endingTitle` in `words.ts`). A `done` step with a `later` line is a publish step: once the lesson saved something (and not while publishing or after a failure) the bubble offers "Not yet"; the Done sheet then says "Saved. Only you see it", leaves that step unticked and shows the line.
- `host.tsx`: the lazy chunk: runs the engine, draws the dimmed page, moves focus, saves the place.
- `watch.ts` (measures the page after a change; no polling) and `listen.ts` (the owner's taps and finished fields; a field the owner went into and left unchanged counts as filled unless it is empty or refused).
- `dom.ts`: finds markers and the page's own dialogs. `place.ts`: hole, blocked areas, bubble and scrolling geometry (over a list taller than the screen the bubble sits on the dimmed top bar when it fits).
- `pieces.tsx`, `tour.css`, `words.ts`: bubble, bar, sheets, Continue card. Plain CSS so none of it lands in the app's first stylesheet. In a sheet or a bubble the words (and steps) scroll; the buttons stay in view with large text.
- `storage.ts`: the lesson left midway and the page tours offered, per business and page, in `localStorage`.

Layers: z 60 (over the app's dialogs), z 40 when the page opens its own dialog that the step is not in; the counter ring (90+) stays on top.
