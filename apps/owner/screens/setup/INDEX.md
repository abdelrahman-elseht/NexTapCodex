# New café setup (being built)

Parent: [owner screens index](../INDEX.md). Spec, approved design and build status: [ONBOARDING.md](../../../../docs/specs/ui-refactor/ONBOARDING.md). It opens at `/owner/businesses/:b/pages/:p/setup/new` and replaces [onboarding/](../onboarding/INDEX.md) when every screen is built. It reuses that folder's draft saving, previews and field rules without changing them.

- `setup-route.tsx`: the route. `use-setup.ts`: the state and saving. `flow.ts`: which screens a plan has and how they are walked (pure; the names are the Worker's `domain/setup-screens.ts`).
- `frame.tsx`: header, bottom bar and the list of steps. `step.tsx`: what a screen is given (`useSetup`) and what it tells the frame (`useStepFrame`).
- `checkpoint.tsx`, `published.tsx`, `page-preview.tsx`: the end of a part and the real page. `home-card.tsx`: Home's "Finish setting up", off until piece P (`NEW_SETUP_LIVE`).
- `reading.tsx`: what was read from photos (empty until the "send" screen is built).
- `copy.ts`: the frame's words. A screen's words live with the screen.
- `screens/`: one file per screen, plus `index.ts` (the list) and `not-built.tsx` (what an unbuilt screen shows).
