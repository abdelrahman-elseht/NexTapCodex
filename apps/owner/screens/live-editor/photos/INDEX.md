# Photos

Parent: [live editor](../INDEX.md). This folder owns the Photos screen (route `?view=photos`; design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`). It excludes the cover (changed on [name, logo and cover](../identity/INDEX.md)), the live picture ([picture](../picture/INDEX.md)), saving and publishing.

- `photos-screen.tsx`: the gallery as customers see it, the cover's row, the count, every photo with those under it, "Add photos" and the upload bar.
- `open-photo.tsx`: one photo opened in place: move, change, fit, remove, and the photos under it.
- `use-gallery.ts`: each step on the gallery, saving by itself, Undo for the last one, adding several files at once (each centred) and the 30 and 14 limits.
