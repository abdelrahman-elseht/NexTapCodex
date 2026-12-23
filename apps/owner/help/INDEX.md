# Help: lessons and page tours

Parent: [owner app](../INDEX.md). Spec: [HELP_AND_LESSONS_SPEC.md](../../../docs/specs/HELP_AND_LESSONS_SPEC.md). A lesson shows where to tap on the real screens; it never taps, types, saves or publishes.

- `launcher.tsx`: the only part in the app's first download. `startLesson(topicId)`, `startTour(screenId)`, the `#lesson=<id>` address and a lesson left midway load the host.
- `key.ts`: the storage key, shared by the launcher and the host.
- `anchors.ts`: the typed list of `data-help` markers lessons may use.
- `types.ts`: the shape of a topic and its steps (step kinds `tap`, `fill`, `see`, `done`, `read`).
- [`topics/`](topics/INDEX.md): the lessons, English and Arabic side by side.
- [`tour/`](tour/INDEX.md): the engine and the on-screen host.
- `content.ts`: the words of today's How to use guide (`screens/help.tsx`); the new Help home replaces it (spec slice 3).

Markers on screens: `data-help="<anchor>"`, plus `data-help-item` on each product and `data-help-state` on Save changes (idle, saving, saved, failed) and Publish products (idle, publishing, published, sent, failed). The side menu's markers come from `apps/shared/app-shell.tsx` (`nav.menu`, `nav.<screen>`). `tests/unit/help-topics.test.ts` fails when a lesson names a missing marker.
