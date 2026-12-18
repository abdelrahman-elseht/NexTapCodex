// What /health reports about a hosted environment's public delivery settings (plan task 6): the public origin, its
// Cloudflare zone and the purge token. Without them a publish cannot purge the cache, so a guest keeps the old page until
// the cache time runs out. Only "ok"/"missing"/"invalid" is reported, never a value.
export type DeliverySettingState = "ok" | "missing" | "invalid" | "not_on_zone";
export interface PublicDeliveryStatus { publicOrigin: DeliverySettingState; cacheZone: DeliverySettingState; purgeToken: DeliverySettingState }

export function publicDeliveryStatus(env: { PUBLIC_PROFILE_ORIGIN?: string; CACHE_PURGE_ZONE_ID?: string; CACHE_PURGE_API_TOKEN?: string }): PublicDeliveryStatus {
  const origin = env.PUBLIC_PROFILE_ORIGIN?.trim().replace(/\/$/, "") ?? "";
  const zone = env.CACHE_PURGE_ZONE_ID?.trim() ?? "";
  const token = env.CACHE_PURGE_API_TOKEN?.trim() ?? "";
  // A workers.dev address has no zone of ours, so no cache rule or purge reaches it (staging until its hostname exists).
  const publicOrigin = !origin ? "missing" : !/^https:\/\/[a-z0-9.-]+$/i.test(origin) ? "invalid"
    : /\.workers\.dev$/i.test(origin) ? "not_on_zone" : "ok";
  const cacheZone = !zone ? "missing" : /^[a-f0-9]{32}$/.test(zone) ? "ok" : "invalid";
  return { publicOrigin, cacheZone, purgeToken: token ? "ok" : "missing" };
}

export const deliveryReady = (status: PublicDeliveryStatus): boolean =>
  status.publicOrigin === "ok" && status.cacheZone === "ok" && status.purgeToken === "ok";
