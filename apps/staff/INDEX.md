# Staff application

Parent: [apps index](../INDEX.md). This directory owns the staff Vite application entry point and build settings. Product screens are implemented in the staff feature wave.

The app consumes shared UI/runtime contracts; it does not own the Worker or static public rendering.

- `features/presentation.tsx` owns staff palette management and business-type assignment; `features/plan-tier.tsx` owns business plan-tier controls; `features/screens/page-refresh.tsx` refreshes every live page after an update.
