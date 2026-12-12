# Profile editor bridge assets

This folder owns preview-only browser interactions layered over the public profile renderer. The bridge communicates selection and section actions to the owner application through `postMessage`; it does not persist edits or alter public output.

Files: `editor-bridge.js` implements selection, the section toolbar, pills with their Example and Hidden tags (placed in screen pixels, fixed overlays), and navigation blocking. It follows the bottom navigation's active tab and the `.stage` scroll. `editor-bridge.css` provides the affordances and the "+ Add" card sizes. Markers come from `src/profile-ui/site/site-editor-marks.ts` and `public/profile-assets/site/editor-marks.js`, except the cart's confirm button, which cart.js draws late and the bridge tags itself (WhatsApp messages editor); the message contract is `apps/owner/screens/live-editor/bridge-messages.ts`.
