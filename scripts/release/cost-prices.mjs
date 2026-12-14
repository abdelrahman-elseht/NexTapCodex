// Prices, included amounts and the arithmetic of the daily cost check (scripts/release/cost-check.mjs). No network here,
// so the unit test checks it. Prices are the Workers Paid plan's, read from Cloudflare's pricing pages on 2026-12-14:
// Workers, D1, Durable Objects (compute and SQLite storage), KV, R2 standard storage and Analytics Engine.
// Analytics Engine is not billed yet ("Currently, you will not be billed"); it is still counted so the check is ready.
// Workers Logs has no meter in the analytics API (and moved to Observability pricing on 2026-12-01), so the report
// points to the dashboard's Billable Usage page for it instead of guessing.

export const PRICES_CHECKED = "2026-12-14";
export const PLAN_FEE_USD = 5;

// unit: what one meter counts; included: per month on Workers Paid; perMillion: dollars per million above it
// (perUnit for storage, dollars per GB-month).
export const METERS = {
  workerRequests: { label: "Worker requests", included: 10e6, perMillion: 0.3 },
  workerCpuMs: { label: "Worker CPU ms", included: 30e6, perMillion: 0.02 },
  d1RowsRead: { label: "D1 rows read", included: 25e9, perMillion: 0.001 },
  d1RowsWritten: { label: "D1 rows written", included: 50e6, perMillion: 1 },
  d1StorageGb: { label: "D1 storage GB", included: 5, perUnit: 0.75, storage: true },
  doRequests: { label: "Durable Object requests", included: 1e6, perMillion: 0.15 },
  doGbSeconds: { label: "Durable Object GB-s", included: 400e3, perMillion: 12.5 },
  doStorageGb: { label: "Durable Object storage GB", included: 5, perUnit: 0.2, storage: true },
  kvReads: { label: "KV reads", included: 10e6, perMillion: 0.5 },
  kvWrites: { label: "KV writes, deletes, lists", included: 1e6, perMillion: 5 },
  r2ClassA: { label: "R2 class A operations", included: 1e6, perMillion: 4.5 },
  r2ClassB: { label: "R2 class B operations", included: 10e6, perMillion: 0.36 },
  r2StorageGb: { label: "R2 storage GB", included: 10, perUnit: 0.015, storage: true },
  aePoints: { label: "Analytics Engine data points", included: 10e6, perMillion: 0.25 },
};

// Resource names decide the environment, so test data on staging never counts as production.
export function environmentOf(name) {
  const n = String(name ?? "").toLowerCase();
  if (n.startsWith("nextap-production") || n.startsWith("nextap_production")) return "production";
  if (n.startsWith("nextap-staging") || n.startsWith("nextap_staging")) return "staging";
  if (n.startsWith("nextap-public-demo") || n.startsWith("nextap_public_demo") || n.startsWith("nextap-owner-demo")) return "demo";
  return "other";
}

// R2 operations that Cloudflare bills as class A (writes and lists); every other billed one is class B.
const CLASS_A = new Set(["ListBuckets", "PutBucket", "ListObjects", "PutObject", "CopyObject", "CompleteMultipartUpload",
  "CreateMultipartUpload", "LifecycleStorageTierTransition", "ListMultipartUploads", "UploadPart", "UploadPartCopy",
  "ListParts", "PutBucketEncryption", "PutBucketCors", "PutBucketLifecycleConfiguration"]);
const FREE_R2 = new Set(["DeleteObject", "DeleteBucket", "AbortMultipartUpload"]);
export function r2Class(action) {
  if (FREE_R2.has(action)) return null;
  return CLASS_A.has(action) ? "r2ClassA" : "r2ClassB";
}
export function kvMeter(action) {
  return /read|get/i.test(String(action)) ? "kvReads" : "kvWrites";
}

// Scales month-to-date use to a 30-day month; storage is a level, not a sum, so it is kept as is.
/** @param {Record<string, number>} usage @param {number} daysElapsed @returns {Record<string, number>} */
export function projectMonth(usage, daysElapsed) {
  const days = Math.max(daysElapsed, 1 / 24);
  /** @type {Record<string, number>} */
  const out = {};
  for (const [key, value] of Object.entries(usage)) out[key] = METERS[key]?.storage ? value : (value * 30) / days;
  return out;
}

// Dollars for one month of account-wide use: the plan fee plus each meter above its included amount. Cloudflare rounds
// billable use up to the next million (or GB), and so does this, so the estimate is never lower than the bill.
export function monthCost(usage, { billAnalyticsEngine = false } = {}) {
  const lines = [];
  let total = PLAN_FEE_USD;
  for (const [key, meter] of Object.entries(METERS)) {
    const used = usage[key] ?? 0;
    const over = Math.max(0, used - meter.included);
    let dollars = meter.storage ? Math.ceil(over) * meter.perUnit : Math.ceil(over / 1e6) * meter.perMillion;
    if (key === "aePoints" && !billAnalyticsEngine) dollars = 0;
    total += dollars;
    lines.push({ key, label: meter.label, used, included: meter.included, share: meter.included ? used / meter.included : 0, dollars });
  }
  return { total: Math.round(total * 100) / 100, lines };
}

// What the owner is warned about: a projected bill over the budget, any meter past the given share of its included
// amount, or a meter that could not be read at all (a missing number is never reported as zero).
export function alarms({ projected, cost, budgetUsd, shareLimit, unread }) {
  const out = [];
  if (cost.total > budgetUsd) out.push(`projected month $${cost.total.toFixed(2)} is over the $${budgetUsd} budget`);
  for (const line of cost.lines) if (line.share >= shareLimit && line.key !== "aePoints") {
    out.push(`${line.label}: ${Math.round(line.share * 100)}% of the included amount (${fmt(projected[line.key])})`);
  }
  for (const name of unread) out.push(`could not read: ${name}`);
  return out;
}

export function fmt(n) {
  if (n == null || Number.isNaN(n)) return "n/a";
  if (Math.abs(n) >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return Number.isInteger(n) ? String(n) : n.toFixed(3);
}
