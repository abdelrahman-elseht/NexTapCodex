# Today's news

Parent: [live editor](../INDEX.md). Spec: `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md` ("Today's news"). Owns the screen that writes the news bar and says how long guests see it. Excludes the question-screen shell ([../question-screen](../question-screen/INDEX.md)), the picture ([../picture](../picture/INDEX.md)) and the hours window (`../editors/hours-editor.tsx`, opened by "Change opening hours").

- `news-screen.tsx`: the screen. "Until I remove it" is the page's own `update.message` (stored label and age stay), saved with the page and shown on Publish. A news with an end is a planned announcement and never goes into the page.
- `standing.ts`: the page's own news per language, and the note kept while a change to it waits for Publish.
- `use-replace-old-news.ts`: once that change is published, ends the news with an end that was on show before it ("one news at a time"). Used by the live editor, so any Publish there counts.
- `news-time.ts`: today's hours, when "until we close today" and a picked day end, which planned changes run now.
- `news-api.ts`: reading, showing, stopping and replacing planned announcements (the same requests as Planned changes; the list is read once when the screen opens, only for someone with Planned changes).
- `news-cut.ts`: the whole slanted news strip cut out of the drawn page, with a dashed place while nothing is written; the setup's news box uses it too.
