// "One news at a time" (screens/live-editor/news/): the note kept while a change to the page's news waits for Publish,
// which news with an end it then ends, and the "how long" card a running news' end stands for. Excludes the screen.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { endNews } from "@/apps/owner/screens/live-editor/news/news-api";
import { choiceForEnd } from "@/apps/owner/screens/live-editor/news/news-time";
import { forgetNewsChange, newsChangedAt, noteNewsChange, withStanding } from "@/apps/owner/screens/live-editor/news/standing";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn(), ownerPut: vi.fn() }));
vi.mock("@/apps/owner/api", () => api);

const ctx = { businessId: "b", pageId: "p", locale: "en" as const, presetId: null };
const page = normalizeProfileModel({ language: "en", businessName: "Kiosk", update: { message: "Old" } }, "ltr");
const news = (id: string, startsAtUtc: string, endsAtUtc = "2099-01-01T00:00:00Z") =>
  ({ id, kind: "announcement", revision: 2, generation: 3, state: "active", startsAtUtc, endsAtUtc, published: { message: { en: id } } });

beforeEach(() => { forgetNewsChange("p"); vi.clearAllMocks(); });

describe("a change to the page's own news", () => {
  it("is noted until the words are back to what they were", () => {
    expect(newsChangedAt("p", page)).toBeNull();
    noteNewsChange("p", page);
    const changed = withStanding(page, "en", "New");
    expect(newsChangedAt("p", changed)).toEqual(expect.any(String));
    // A second change keeps the words from before the first.
    noteNewsChange("p", changed);
    expect(newsChangedAt("p", page)).toBeNull();
    expect(newsChangedAt("p", withStanding(changed, "en", ""))).toEqual(expect.any(String));
  });
});

describe("ending the news with an end that a newer one replaces", () => {
  const running = [news("older", "2020-01-01T08:00:00Z"), news("newer", "2020-01-02T08:00:00Z"), news("over", "2020-01-01T00:00:00Z", "2020-01-01T01:00:00Z")];
  const ended = () => api.ownerPost.mock.calls.map((call) => call[2]);
  beforeEach(() => { api.ownerGet.mockResolvedValue({ schedules: running }); api.ownerPost.mockResolvedValue({}); });

  it("ends every one on show but the one kept", async () => {
    await endNews(ctx, { keep: "newer" });
    expect(ended()).toEqual(["/schedules/older/cancel"]);
  });

  it("leaves one that started after the change being published", async () => {
    await endNews(ctx, { startedBy: "2020-01-01T12:00:00.000Z" });
    expect(ended()).toEqual(["/schedules/older/cancel"]);
  });

  it("says when one could not be ended", async () => {
    api.ownerPost.mockRejectedValue(new Error("offline"));
    await expect(endNews(ctx)).rejects.toThrow("offline");
  });
});

describe("the \"how long\" card for a news on show", () => {
  const zone = "Africa/Cairo", closing = "2026-12-26T21:00:00.000Z";
  it("is today's closing when it ends then, else the last day it shows", () => {
    expect(choiceForEnd("2026-12-26T21:00:00Z", closing, zone)).toEqual({ howLong: "close", day: "" });
    // Midnight after the 28th, Cairo time.
    expect(choiceForEnd("2026-12-28T22:00:00Z", closing, zone)).toEqual({ howLong: "day", day: "2026-12-28" });
    expect(choiceForEnd("2026-12-28T13:00:00Z", closing, zone)).toEqual({ howLong: "day", day: "2026-12-28" });
  });
});
