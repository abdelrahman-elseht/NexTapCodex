# About

Parent: [live editor](../INDEX.md). This folder owns the About screen (route `?view=about`; design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`). Excludes the live picture ([picture](../picture/INDEX.md)) and the guest page.

- `about-screen.tsx`: the real part on top, the Title and Your words boxes, saved when a box is left and on Done. The usual title is stored as none. An empty About shows a dashed place to the owner; guests do not see it.
