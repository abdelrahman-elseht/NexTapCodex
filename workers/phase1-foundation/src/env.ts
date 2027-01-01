import type { CounterLock } from "./domain/counter";
import type { VerifiedOwnerClaims } from "./security/identity";
import type { AnalyticsEngineDataset, D1Database, DurableObjectNamespace, Fetcher, KVNamespace, R2Bucket, RateLimit } from "@cloudflare/workers-types";
import type { TapRollupEnv } from "./domain/taps";

export type StaffRole = "administrator" | "publisher" | "editor" | "inventory" | "auditor";

export interface Env {
  APP_ENV: string;
  LOCAL_TEST_AUTH: string;
  LOCAL_OWNER_DEMO?: string;
  // Local demo only (dev:staff): /local/preview/site loads the minified first-view bundle that the demo asset build writes.
  SITE_SCRIPT_BUNDLE?: string;
  /** Local demo only (dev-local-app.mjs): this published slug shows the Northside demo content (the preview's) instead of its saved content. */
  LOCAL_DEMO_PAGE_SLUG?: string;
  LOCAL_OWNER_DEMO_DATABASE_NAME?: string;
  LOCAL_OWNER_DEMO_PERSIST_DIRECTORY?: string;
  SUPABASE_ENABLED: string;
  DIAGNOSTICS_ENABLED: string;
  CLOUDFLARE_ACCESS_ISSUER?: string;
  CLOUDFLARE_ACCESS_AUD?: string;
  // Optional, older setups only: owners now sign in by emailed code (security/owner-sign-in.ts). When both are set, a
  // Cloudflare Access owner token is still accepted after the session cookie.
  OWNER_ACCESS_ISSUER?: string;
  OWNER_ACCESS_AUD?: string;
  DB: D1Database;
  PUBLIC_OUTPUT: R2Bucket;
  PRIVATE_MEDIA: R2Bucket;
  LOOKUP_CACHE: KVNamespace;
  // The order-check Durable Object (order-book-object.ts), one per page; the owner Worker binds the staff Worker's class.
  // Unset (the tests): the same rules run on D1 (domain/order-book.ts).
  ORDER_BOOK?: DurableObjectNamespace;
  /** Set only inside the order book object, for a tap over a staff connection (order-book-staff-calls.ts): the SHA-256 of the sign-in
   * cookies the connection was opened with. Never a binding, so no request can bring it. */
  LIVE_SIGN_IN?: { session: string; counter: string | null };
  // "off" stops staff taps over their open connection (order-book-staff-calls.ts): each is a request again. Anything else, or unset, is on.
  STAFF_LINE?: string;
  // "off" stops friends in a group order from waiting for their stamp (routes/pager-friend.ts); anything else, or unset, is on.
  FRIEND_STAMPS?: string;
  ASSETS: Fetcher;
  // The tap counter (domain/taps.ts): the guest page's tap summaries go to this Analytics Engine dataset; unset (local, the
  // tests) means they are dropped. TAPS_DATASET names the same dataset for the nightly rollup's query.
  TAPS?: AnalyticsEngineDataset;
  TAPS_DATASET?: string;
  // Read-only access for the rollup: the Analytics SQL binding (preferred, no token), or a read-only token and its account.
  ANALYTICS_SQL?: NonNullable<TapRollupEnv["ANALYTICS_SQL"]>;
  ANALYTICS_READ_TOKEN?: string;
  ANALYTICS_ACCOUNT_ID?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  // The customer's gift PIN reset email (domain/loyalty-pin-email.ts), through Cloudflare Email Service's send_email binding.
  // With either one missing, "forgot my PIN" answers email_unavailable; a manager can still reset.
  EMAIL?: { send(message: { to: string; from: string; subject: string; html: string; text: string }): Promise<unknown> };
  LOYALTY_EMAIL_FROM?: string;
  INVITATION_TOKEN_ENCRYPTION_KEY?: string;
  OWNER_INVITATION_URL_TEMPLATE?: string;
  // https origin that serves published profiles at /b/{slug}; when unset, owners get no live-page link (domain/public-page-url.ts).
  PUBLIC_PROFILE_ORIGIN?: string;
  // Cloudflare zone of PUBLIC_PROFILE_ORIGIN and a token limited to purging its cache; publish purges only the page's own
  // URLs (domain/public-static-host.ts). Unset locally, so nothing is purged there.
  CACHE_PURGE_ZONE_ID?: string;
  CACHE_PURGE_API_TOKEN?: string;
  // The plan's subrequest limit per invocation, which the cron stops under (domain/subrequest-budget.ts). Unset: the free
  // plan (1,000 to Cloudflare services, 50 to the internet). Paid plan: 10000 (set in wrangler.jsonc).
  CRON_SUBREQUEST_LIMIT?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  PAGER_IP_LIMITER?: RateLimit;
  PAGER_PAGE_LIMITER?: RateLimit;
  PAGER_DEDUPE_LIMITER?: RateLimit;
  /** Guest orders: per phone (order cookie) 6, per IP 45, per page 60 a minute (routes/pager.ts). */
  PAGER_PHONE_LIMITER?: RateLimit;
  PAGER_ORDER_IP_LIMITER?: RateLimit;
  PAGER_ORDER_PAGE_LIMITER?: RateLimit;
  // Holds each network address's owner sign-in code requests and code checks (routes/owner-sign-in.ts).
  OWNER_SIGN_IN_IP_LIMITER?: RateLimit;
  // Secret (at least 32 characters) that signs loyalty phone hashes (domain/loyalty-keys.ts). Local runs use a fixed demo
  // key when unset; anywhere else loyalty answers loyalty_not_configured until it is set.
  LOYALTY_PHONE_KEY?: string;
  // Optional: signs the guests' private card tokens (domain/loyalty-keys.ts). Changing it switches off every token guests
  // hold, for example after one leaked; unset means the phone key signs them.
  LOYALTY_CARD_KEY?: string;
  // Telegram operations bot (src/bot). Token and webhook secret (at least 32 characters, sent by Telegram in
  // X-Telegram-Bot-Api-Secret-Token) are Worker secrets; unset means /telegram/webhook answers 404 and the owner app
  // cannot make link codes. TELEGRAM_API replaces the public API (tests).
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_API?: Fetcher;
  // The bot's and onboarding assistant's models through OpenRouter (bot/openrouter.ts). OPENROUTER_API_KEY is a Worker
  // secret; real calls run only when AI_MODELS_ENABLED is "true" too, so setting the key alone spends nothing. Model ids
  // default to liquid/d1.3-ultra (decision) and z-ai/glm-5.3-flash (text). OPENROUTER_API replaces the API (tests).
  OPENROUTER_API_KEY?: string;
  AI_MODELS_ENABLED?: string;
  OPENROUTER_DECISION_MODEL?: string;
  OPENROUTER_TEXT_MODEL?: string;
  OPENROUTER_API?: Fetcher;
}

export interface StaffActor {
  subject: string;
  role: StaffRole;
  capabilities: ReadonlySet<string>;
}

export interface OwnerActor {
  issuer: string;
  subject: string;
  email: string;
  identityId: string;
  isLocalDemoOwner?: true;
}

export interface AppVariables {
  actor: StaffActor;
  ownerActor?: OwnerActor;
  /** This request's sign-in, its session read in one D1 call with the cashier phone's lock (routes/owner-counter.ts counterGate). */
  ownerClaims?: Promise<VerifiedOwnerClaims | null>;
  /** Set by security/identity.ts when the request's session cookie was ended by a sign-out. */
  sessionSignedOut?: boolean;
  // Set by routes/owner-counter.ts when this phone is in cashier mode (its cookie matches an active lock).
  counterLock?: CounterLock;
  /** The counter phone's café tier, read by routes/owner-counter.ts requireCounter. */
  counterPlanTier?: string | null;
  requestId: string;
  requestStartedAt: number;
  requestFailed: boolean;
}
