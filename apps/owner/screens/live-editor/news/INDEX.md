# Today's news

Parent: [live editor](../INDEX.md). Spec: `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md` ("Today's news"). Owns the screen that writes the news bar and says how long guests see it. Excludes the question-screen shell ([../question-screen](../question-screen/INDEX.md)), the picture ([../picture](../picture/INDEX.md)) and the hours window (`../editors/hours-editor.tsx`, opened by "Change opening hours").

- `news-screen.tsx`: the screen. "Until I remove it" is the page's own `update.message` (stored label and age stay), saved with the page and shown on Publish. A news with an end is a planned announcement and never goes into the page.
- `news-time.ts`: today's hours, when "until we close today" and a picked day end, which planned changes run now.
- `news-api.ts`: reading, showing and stopping the planned announcement (the same requests as Planned changes; the list is read once when the screen opens, only for someone with Planned changes).
