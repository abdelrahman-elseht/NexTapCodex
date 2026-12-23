# Site fonts

Purpose: self-host the prototype's Poppins and Open Sans faces for the bound English profile page.

Boundary: `fonts.css` defines only page-used weights and available Latin, Latin Extended, Cyrillic, Greek, and Vietnamese subsets. The Arabic page uses the shared Tajawal files through `site-rtl.css`. The raw comparison page keeps its Google Fonts links.

Important files:
- `fonts.css`: local `@font-face` rules for Open Sans 400/600 and Poppins 500/600, with matching subset files for each face.
- `open-sans-*.woff2`, `poppins-*.woff2`: prototype supplied files. Poppins has Latin and Latin Extended subsets only.
- `*-basic-*.woff2`: cut from the Latin files with fonttools `pyftsubset` (all layout features kept) to the characters the English copy uses; the Latin file covers the rest of Latin.

Licence: SIL Open Font License 1.1 (Google Fonts).

Navigation: Parent [profile-assets/site](../INDEX.md); renderer [profile-ui/site](../../../../src/profile-ui/site/INDEX.md).
