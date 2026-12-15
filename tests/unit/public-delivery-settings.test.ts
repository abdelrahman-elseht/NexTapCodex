import { describe, expect, it } from "vitest";
import { deliveryReady, publicDeliveryStatus } from "../../workers/phase1-foundation/src/domain/public-delivery-settings";

const zone = "0123456789abcdef0123456789abcdef";

describe("public delivery settings for /health", () => {
  it("is ready only with a zone hostname, a zone id and a purge token", () => {
    const status = publicDeliveryStatus({ PUBLIC_PROFILE_ORIGIN: "https://staging.nextap.services/", CACHE_PURGE_ZONE_ID: zone, CACHE_PURGE_API_TOKEN: "t" });
    expect(status).toEqual({ publicOrigin: "ok", cacheZone: "ok", purgeToken: "ok" });
    expect(deliveryReady(status)).toBe(true);
  });

  it("names each missing or wrong setting and never its value", () => {
    expect(publicDeliveryStatus({})).toEqual({ publicOrigin: "missing", cacheZone: "missing", purgeToken: "missing" });
    const status = publicDeliveryStatus({ PUBLIC_PROFILE_ORIGIN: "http://x.example", CACHE_PURGE_ZONE_ID: "not-a-zone", CACHE_PURGE_API_TOKEN: "secret-token" });
    expect(status).toEqual({ publicOrigin: "invalid", cacheZone: "invalid", purgeToken: "ok" });
    expect(JSON.stringify(status)).not.toContain("secret-token");
    expect(deliveryReady(status)).toBe(false);
  });

  it("treats a workers.dev origin as not on our zone", () => {
    const status = publicDeliveryStatus({ PUBLIC_PROFILE_ORIGIN: "https://nextap-staging-staff.x.workers.dev", CACHE_PURGE_ZONE_ID: zone, CACHE_PURGE_API_TOKEN: "t" });
    expect(status.publicOrigin).toBe("not_on_zone");
    expect(deliveryReady(status)).toBe(false);
  });
});
