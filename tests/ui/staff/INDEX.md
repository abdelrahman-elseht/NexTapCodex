# Staff UI tests

Parent: [UI tests](../INDEX.md). This folder contains focused tests for the staff application’s API boundary and UI behavior, using synthetic fixtures only.

It excludes Worker contract tests and shared runtime tests.

`staff-error-words.test.tsx` fails when a code written in the staff routes or the domain modules they import has no words, and covers unknown codes, stored codes and activity log names.
`analytics-report.test.tsx` covers the staff tap report: day rows by name, an empty range, and a plan without tap counts.
`staff-rights.test.tsx` covers the grey buttons of a role that may not act: who may, the line under the button, and that unknown rights block nothing.
- `plans-part1-staff.test.tsx`: the plan card and New business with three tiers and Pro, the monthly price, and what a change starts and stops.
