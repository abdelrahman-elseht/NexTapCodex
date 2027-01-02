// Owns the check of a Telegram Mini App's launch data (bot/init-data.ts). The token and every field are made up.
import { describe, expect, it } from "vitest";
import { checkInitData } from "../../workers/phase1-foundation/src/bot/init-data";
import { signedInitData } from "../fixtures/telegram-init-data";

const TOKEN = "123456:made-up-token", NOW = new Date("2026-12-31T00:10:00Z"), MINUTE = 60_000;
const check = (data: string) => checkInitData(data, TOKEN, NOW);
const signed = (ago = MINUTE, rest: { user?: string; fields?: Record<string, string> } = {}) => signedInitData(TOKEN, { at: NOW.getTime() - ago, ...rest });

describe("Telegram launch data", () => {
  it("gives the signed user id, with the signature field inside the signed text", async () => {
    expect(await check(signed())).toBe("555");
    // dropped or changed, the text is no longer the one that was signed
    for (const change of [(data: URLSearchParams) => data.delete("signature"), (data: URLSearchParams) => data.set("signature", "other")]) {
      const data = new URLSearchParams(signed());
      change(data);
      expect(await check(data.toString())).toBeNull();
    }
  });

  it("lasts an hour and is never from the future, give or take half a minute between the clocks", async () => {
    expect(await check(signed(60 * MINUTE))).toBe("555");
    expect(await check(signed(60 * MINUTE + 1_000))).toBeNull();
    expect(await check(signed(-30_000))).toBe("555");
    expect(await check(signed(-31_000))).toBeNull();
    expect(await check(signed(0, { fields: { auth_date: "soon" } }))).toBeNull();
  });

  it.each<[string, () => string]>([
    ["nothing", () => ""],
    ["no hash", () => signed().replace(/&?hash=[0-9a-f]+/, "")],
    ["a hash that is not one", () => signed().replace(/hash=[0-9a-f]+/, "hash=zz")],
    ["another user with the old hash", () => signed().replace("555", "556")],
    ["another bot's token", () => signedInitData("999:other", { at: NOW.getTime() })],
    ["a second user field", () => `${signed()}&user=${encodeURIComponent('{"id":556}')}`],
    ["a second hash", () => `hash=${"0".repeat(64)}&${signed()}`],
    ["more than 4 KB", () => signed(MINUTE, { fields: { start_param: "x".repeat(4_096) } })],
    ["no user", () => signed(MINUTE, { user: "" })],
    ["a user that is not JSON", () => signed(MINUTE, { user: "555" })],
    ["an id that is text", () => signed(MINUTE, { user: '{"id":"555"}' })],
  ])("refuses %s", async (_name, data) => { expect(await check(data())).toBeNull(); });

  it("refuses signed fields that were cut elsewhere, though the signed text is the same", async () => {
    const data = new URLSearchParams(signed());
    data.set("query_id", `${data.get("query_id")}\nsignature=${data.get("signature")}`);
    data.delete("signature");
    expect(await check(data.toString())).toBeNull();
  });

  it("refuses everything while the bot has no token", async () => {
    expect(await checkInitData(signedInitData("", { at: NOW.getTime() }), "", NOW)).toBeNull();
  });
});
