# Guest site template fonts

Boundary: content addressed Latin and Arabic heading subsets and the four body font families used by the guest site's owner approved templates (37 templates). Files are copied from `docs/mockups/guest-templates/fonts`; identical font bytes share one file.

Files: heading faces `<template>-latin.<hash>.woff2` and `<template>-arabic.<hash>.woff2` (a template whose Arabic or Latin bytes equal an earlier template's has no file of its own and names that one; classic has none), and body faces `body-<family>-<weight>.<hash>.woff2` and `body-<family>-ar-<weight>.<hash>.woff2` for the families rubik, plex, alexandria and readex at weights 400 and 600. `<hash>` is the first 16 hex characters of the file's SHA-256, so a changed cut gets a new name and every file is cached as immutable (`public/_headers` lists each one; `tests/unit/public-cache-policy.test.ts` keeps the list equal to this folder). File names are written in `src/domain/site-templates-data-*.ts` (headings) and `src/domain/site-template-body-fonts.ts` (body faces).

Licences: `OFL.txt` (SIL Open Font License 1.1), `APACHE-2.0.txt` (Apache License 2.0, only for Chewy and Luckiest Guy, which Google Fonts publishes under it) and `FONT-NOTICES.txt` (one block per font family with its copyright notice, licence and files). The three text files are plain static files with no cache rule.
