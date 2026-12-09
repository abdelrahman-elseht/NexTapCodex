# Staff screens

This folder owns route-level staff screen modules and the shared presentation controls used by them. It consumes staff API/state modules and shared application UI; it does not define backend contracts.

- `workspace-overview.tsx`, `branches.tsx`, and `profile-factory.tsx` own the workspace routes. `business-lifecycle.tsx` owns overview name/archive controls; `page-lifecycle.tsx` owns page row archive/restore dialogs.
- `operations.tsx` owns the operations route and its panels.
- `staff-access.tsx` owns staff access controls.
- `shared.tsx` owns reusable screen header, field, page selector, contract notice, and operation error presentation.
- `INDEX.md` maps this screen module boundary.
