---
Status: current catalog; curated and updated with shared contracts
Owner: NexTap engineering
Supersedes: none
Path globs: ["src/components/**", "src/lib/**"]
Topic tags: [components, domain, reuse, architecture]
---

# Shared Components and Services

This is a curated index of stable shared UI and domain interfaces, not a list of every helper in `src/`. Route-private UI stays beside its route in `_components/`; this catalog is for interfaces with multiple callers or a durable cross-route/domain contract. The implementation remains the source of truth for types and behavior.

For placement and dependency direction, see [Repository Architecture](ARCHITECTURE.md). For business and routing vocabulary, see [CODEBOOK](../CODEBOOK.md). Update this catalog when a listed public contract changes or a genuinely shared export is added, moved, or removed.

## Shared UI

| Export | Location | Purpose and contract | Runtime/side effects | Primary verification |
| --- | --- | --- | --- | --- |
| `BrandLogo` | `src/components/ui/brand-logo.tsx` | NexTap brand mark used across public/admin surfaces | React UI; no domain persistence | Public journey and relevant visual smoke |
| `SubmitButton` | `src/components/ui/submit-button.tsx` | Shared submit control with pending-state behavior | React UI; form state | Form/action E2E and route tests |
| `ConfirmSubmitButton` | `src/components/ui/confirm-submit-button.tsx` | Confirmation affordance for destructive form submission | React UI; confirmation flow | Destructive-action dialog E2E |
| `AdminNav` | `src/components/admin/admin-nav.tsx` | Owner/admin navigation shell | Client UI; current session-aware admin routes | Admin navigation/browser journeys |
| `AdminListLoading` | `src/components/admin/admin-list-loading.tsx` | Loading presentation for admin list surfaces | React UI | Loading/error-state E2E |
| `AdminFeedback`, `useAdminFeedback` | `src/components/admin/feedback.tsx` | Shared admin feedback context/provider | Client state; no persistent side effects | Admin mutation success/failure journeys |
| `MutationForm`, `FilterForm`, `useMutationState` | `src/components/admin/mutation-form.tsx` | Shared admin mutation and filter form behavior/state | React UI; dispatches caller-supplied mutation | Business/card mutation E2E |
| `useMutationLocks`, `acquireMutation` | `src/components/admin/mutation-locks.ts` | Prevents overlapping client-side mutations for keyed resources | Client in-memory coordination; not a database lock | Admin mutation recovery E2E |
| `CopyNfcUrl` | `src/components/admin/copy-nfc-url.tsx` | Copies stable card destination URL | Browser clipboard interaction | Card URL/NFC E2E |
| `ManagedImage` | `src/components/business/managed-image.tsx` | Responsive managed image presentation | Browser image request; no storage write | `media-rendering.e2e.ts` |
| `PublicSnapshot` | `src/components/business/public-snapshot.tsx` | Renders a public publication snapshot and its enabled sections/actions | React UI; consumes publication data | Public journey, payment, media, contact E2E |
| `GalleryView`, `DeferredGallery` | `src/components/business/gallery-view.tsx`, `deferred-gallery.tsx` | Accessible gallery rendering and deferred gallery interaction | Browser UI; media requests | Media rendering E2E |
| `SocialLinks` | `src/components/business/social-links.tsx` | Displays provider-aware social destinations | React UI; external links | `provider-links.e2e.ts`, public journey |
| `PaymentLogo` | `src/components/business/payment-logo.tsx` | Provider-specific payment mark | React UI | Payment/public-provider tests |
| `PaymentAction` | `src/components/business/copy-payment.tsx` | Public payment instruction/copy action | Browser clipboard; no payment processing | `public-security.e2e.ts`, `wallet-payment.e2e.ts` |

This list intentionally does not enumerate route-local editor controls, private visual helpers, or every icon. If a UI primitive grows beyond one route, first inspect its current callers and accessibility/runtime needs, then add it here only when its shared contract is stable.

## Domain Services and Types

| Export/interface | Location | Purpose and contract | Runtime/side effects | Primary verification |
| --- | --- | --- | --- | --- |
| `requireOwner`, `AdminCapability` | `src/lib/auth/owner.ts` | Authorizes owner capability on server operations | Server; reads identity/authorization through current auth integration | `auth-session.test.ts`, auth/non-owner E2E |
| `publicSlugPattern`, `getPublicPublication` | `src/lib/business/public-publication.ts` | Validates public slug shape and resolves a published snapshot | Server; current implementation reads publication through Supabase-backed route path | `public-publication.test.ts`, `public-security.e2e.ts` |
| `PublicationSnapshot`, `PublicationSection` | `src/lib/business/publication.ts` | Visitor-facing publication projection and enabled sections | Shared data contract; current persistence is described by migrations/tests | Publication and rendering tests |
| `compileContact`, `ContactConfig`, `ContactProjection` | `src/lib/business/contact.ts` | Validates editor contact data and compiles safe public contact projection | Pure domain logic; no persistence | Contact unit tests, `contacts.e2e.ts` |
| `contactResponse`, `downloadContact` | `src/lib/business/contact-download.ts` | Builds or serves downloadable contact responses | Server route; may read managed contact photo | `contact-download.test.ts`, contacts E2E |
| `providerMetadata`, `normalizeProviderValue`, `phoneHref`, `whatsappHref`, `paymentLinkHref` | `src/lib/business/providers.ts` | Provider labels, value normalization, and safe action destinations | Pure domain logic | `providers.test.ts`, `delivery-providers.test.ts`, provider-link E2E |
| `businessSlugSchema`, `parseDraftPayload`, `ParsedDraft` | `src/lib/business/draft.ts` | Validates public slug shape and parses editor draft payloads | Pure domain validation; persistence is delegated to route/service callers | Draft/editor unit tests |
| `saveCompletionMessage`, `needsExitWarning` | `src/lib/business/editor-save.ts` | Defines editor save acknowledgement and unsaved-work warning decisions | Pure domain logic | Editor-save tests and editor E2E |
| `buildWalletUssdCode`, `dialerHref` | `src/lib/business/wallet-ussd.ts` | Builds configured wallet-dialer payloads | Pure formatting; feature remains configuration-gated | Wallet unit/E2E tests |
| `contactCropSchema`, `cropRectangle`, `contactPhotoUrl` | `src/lib/business/contact-crop.ts` | Contact photo crop projection and URL selection | Pure validation/geometry | `contacts-ux.test.ts`, contacts UX E2E |
| `CARD_ORIGIN`, `cardUrls`, `manifestCsv`, `nfcCsv`, `qrSvg`, `manufacturingZip` | `src/lib/cards/card-manufacturing.ts` | Stable card URL and manufacturing artifact generation | Pure formatting plus ZIP/QR generation | `card-manufacturing.test.ts`, card manufacturing E2E |
| `consumeRateLimit` | `src/lib/security/rate-limit.ts` | In-process request limiting for supported handlers | Runtime-local memory; not a distributed rate limiter | `security-limits.test.ts` and route tests |
| `sanitizeSentryEvent`, `sanitizeSentryBreadcrumb`, `sanitizeSentrySpan` | `src/lib/observability/sentry.ts` | Removes sensitive material from telemetry payloads | Server/client instrumentation boundary | `sentry-sanitization.test.ts`, observability E2E |
| `prepareImage`, `optimizeImage`, `inspectStillRaster` | `src/lib/media/prepare.ts`, `optimize.ts`, `inspect.ts` | Validates and produces optimized image data | Node/server image processing; current implementation uses `sharp` | Media preparation/inspection tests and upload E2E |
| `ImageEdit`, `imageCropRectangle`, `renderImageCrop` | `src/lib/media/image-edit.ts` | Validated image-crop geometry/rendering contract | Server image processing; remote image source policy applies | Image edit tests, image crop E2E |

The current data/auth/storage adapters under `src/lib/supabase/` and `src/lib/media/store.ts` are integration boundaries rather than reusable product contracts. Their current behavior must not be described as Cloudflare behavior until the migration phases implement and verify replacements.

## Reuse and Change Rules

- Search this catalog and actual imports before adding a shared export. Similar names do not imply equivalent behavior; avoid forcing distinct contracts into a conditional-heavy abstraction.
- Keep route composition in `src/app/`, browser UI under `src/components/` or route `_components/`, and domain behavior under `src/lib/<domain>/` as documented in Architecture.
- Add focused unit coverage for pure shared contracts and browser coverage for user-visible behavior. The test path is guidance; check the current test file and actual callers before relying on a mapped test.
- Update the owner, contract, runtime/side-effect note, and primary test when a listed interface changes.
- For new Worker/D1/KV/R2 implementations, add their contracts here only when they become real shared interfaces. Do not list hypothetical modules or create placeholder packages to make the catalog look complete.
- Terra review may use this catalog as a reuse index, but it must also inspect registered relevant specs, callers, tests, and the actual changed implementation. Catalog similarity alone is not a defect.
