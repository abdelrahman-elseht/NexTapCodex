# Prototype site fonts

Purpose: Self-hosted copies of the prototype's Google Fonts (Instrument Sans, Open Sans, Poppins), served at `/profile-assets/site/fonts/`, so the bound public page makes no third-party font requests.

Boundary: Font files and their rules only. The page links `fonts.css` and preloads the first-screen Latin faces in `src/profile-ui/site/render-site-page.ts`.

Important files:
- `fonts.css`: Google's @font-face rules for the prototype's weights, with local URLs. Same unicode-range and font-display as Google's CSS. Generated from `https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@500;600&family=Open+Sans:wght@400;600&family=Poppins:wght@500;600&display=swap`.
- `<family>-<subset>-<weight>.woff2`: one file per subset that Google lists. Instrument Sans and Open Sans are variable files that serve both 500/600 and 400/600, so their 600 faces point at the same file.

Licence: SIL Open Font License 1.1 (Google Fonts). Keep the licence with any copy of these files.

Navigation: Parent [profile-assets/site](../INDEX.md).
