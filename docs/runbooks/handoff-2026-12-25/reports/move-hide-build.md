# Move and hide parts, plus the two fixes after its test (2026-12-25)

Branch `claude/uiux-refactoring`. Pushed. No migration, no added requests while editing, no customer animation changed.

## Pushed
| Commit | What |
|---|---|
| 1a8516be | Move and hide parts on the real page; the guest's own bottom bar switches Home, Menu, Cart. Code: `apps/owner/screens/live-editor/arrange/` |
| b78f0caf | "Changed on another phone" message keeps its width at 390 and 320 px. Wi-Fi now offers "Keep my change" / "Use the other version"; nothing is sent until the owner picks. Code: `live-editor/wifi/use-wifi.ts`, `question-screen/question-screen.tsx` |

Choices made while building move/hide (the owner can change them): "Change" and a close button in the part's bar; only Home parts under the contact buttons move or hide; no "add" cards, Publish or language switch on that screen.

## Checked for b78f0caf
- Type check, lint, architecture, file budget, encoding, docs and customer-view checks passed.
- Unit and UI tests: 3649 passed, 2 failed, both in `tests/unit/help-pictures` (loyalty pictures, not from this work).
- In the running app, English and Arabic: the message at 390 and 320 px on the edit view, See my page and the first screen. The Wi-Fi choice with two pages on the network screen (both languages, 390 and 320 px) and on the questions form (Arabic, 320 px only).

## Not tested
- A separate tester has not retested b78f0caf.
- Losing the connection while choosing; big screen; real phone; the choice on the app's `/wifi` route; the questions form in English.
- Browser e2e files were not re-run after b78f0caf.
- Move/hide: the tester's pictures are with the owner's files. A brand-new empty business and playing the help lesson were not tried.

## Left open
- Help pictures are not remade (`node scripts/help-shots.mjs`, once, at the end). The old `pages_editor-close` pictures were deleted with their record entry.
- Seen, not changed: at 320 px the "See my page" top bar title is cut to about one letter.

## Pictures
With the owner's files (demo data).
