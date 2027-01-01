// Owns the four loyalty settings an owner asks for in words (PUT /loyalty/settings): stamps for friends too, the stamps needed with a percent
// gift, the gap between stamps and the smallest order, saved together, and the values the save refuses. Excludes what each setting does to a
// stamp (phase1-loyalty-counter, -orders and -confirm.test.ts) and the other refusals (the same files and -gift-settings).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_MIN_ORDER_MINOR } from "../../workers/phase1-foundation/src/domain/loyalty-minimum";
import { GiftShop, json, type Json } from "../fixtures/loyalty-gift-shop";

const OWNER_SETUP = { stampsNeeded: 5, cooldownMinutes: 1440, minOrderMinor: 25_000, groupStamps: "members" };
const TWENTY_OFF = { kind: "deal", deal: { kind: "order_off", pct: 20 } };

describe("the owner's loyalty settings", () => {
  let shop: GiftShop;
  beforeAll(async () => { shop = await GiftShop.open("phase1-loyalty-owner-settings"); });
  afterAll(async () => shop?.close());

  const settings = () => Promise.resolve(shop.staff("branch-a/loyalty/settings")).then(json);

  it("saves friends' stamps, 5 stamps for a 20% gift, a day between stamps and a smallest order together, and refuses bad values", async () => {
    expect((await shop.program({ ...OWNER_SETUP, gift: TWENTY_OFF })).status).toBe(200);
    const saved = await settings();
    expect(saved).toMatchObject({ program: OWNER_SETUP, gift: TWENTY_OFF });

    const bad: Json[] = [{ stampsNeeded: 1 }, { stampsNeeded: 21 }, { stampsNeeded: 4.5 }, { cooldownMinutes: -1 }, { cooldownMinutes: 1.5 },
      { minOrderMinor: -1 }, { minOrderMinor: 2.5 }, { minOrderMinor: MAX_MIN_ORDER_MINOR + 1 }, { groupStamps: "everyone" }];
    for (const wrong of bad) {
      const refused = await shop.program({ ...OWNER_SETUP, ...wrong });
      expect([wrong, refused.status]).toEqual([wrong, 400]);
    }
    expect(await settings()).toEqual(saved);
  });
});
