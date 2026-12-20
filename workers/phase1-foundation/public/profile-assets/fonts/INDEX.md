# Profile fonts

Purpose: Holds the Arabic font faces used by the prototype site's RTL stylesheet and the Tajawal license.

Boundary: Includes the Tajawal faces used by the prototype site's Arabic stylesheet. English prototype fonts live under `../site/fonts/`; the guest site templates' heading and body fonts and their licences live under `templates/` ([index](templates/INDEX.md)); keep source font files and licenses together.

Files: `tajawal-400-500.65d457016b34bfa0.woff2`, `tajawal-600-700.dc3ac11aa47eef22.woff2`, and `OFL-tajawal.txt`.

Tajawal faces are a subset (Arabic U+0600-06FF, U+FD3E-FD3F, Latin U+0020-007E; no presentation-form code points); see docs/known-issues/customer-site.md for how they were cut. A new cut gets a new name: the first 16 hex of its SHA-256.
