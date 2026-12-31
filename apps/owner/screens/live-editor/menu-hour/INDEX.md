# Menu at an hour

Parent: [live editor](../INDEX.md). The hour slider over "See my page" on a page with menu times. It runs on the phone: the times come from the loaded preview's own data, and moving it posts one message to the preview frame, with no request and no reload. Whether a time is on is decided by the shared rule (`public/profile-assets/site/menu-times.js`), never here.

- `preview-menu.ts`: reads the times and the café's zone from the loaded preview; null hides the slider (no times, or a plan below tier 3).
- `hour-slider.tsx` (loaded lazily by `../live-editor-screen.tsx`): "See the menu at", the day picker, the slider and "Now".
- `days.ts`: the café's day and minute now, the days to pick from, and the slider's ends.

The preview's side is `workers/phase1-foundation/public/profile-assets/editor/menu-times-preview.js`, added by `src/domain/preview-page.ts` to the draft preview only.

While the slider shows, the preview keeps at least 320 px: on a short screen the whole of "See my page" scrolls and the slider stays stuck to the top (`../live-editor-screen.tsx`).
