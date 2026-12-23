// Cron expressions of the Worker's scheduled handler (must match the triggers in wrangler config).
// Kept out of index.ts because Wrangler treats every export of the Worker entry as an entrypoint and rejects strings.
export const SCHEDULE_CATALOG_CRON = "*/5 * * * *";
export const WIFI_LEAD_EXPIRY_CRON = "0 * * * *";
export const BOT_PUBLISH_CRON = "* * * * *";
