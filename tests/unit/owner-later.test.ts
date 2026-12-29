// The staff app's booked orders (apps/owner/later/): what the live connection's list and steps make of them, that nothing is asked
// for an order already known, a "Start making" that was not saved, and how their times read in both languages.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bookedNow, connectBooked, openedBooked, startBooked, stepBooked, toStart } from "../../apps/owner/later/store";
import { dayTime, dueLine, lateLine, startsText } from "../../apps/owner/later/words";
import { readStaffMessage } from "../../apps/owner/unrung/state";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const MIN = 60_000, HOUR = 60 * MIN;
const server = (n: number, now: number, more: object = {}) => ({ id: id(n), at: now - HOUR, day: "2027-01-12", kind: "delivery", state: "confirmed", doneAt: now - HOUR, due: now + 2 * HOUR, start: now + HOUR,
  sale: { table: "", mode: "delivery", items: [{ n: "Latte", q: 2 }] }, who: { name: "Sara" }, ...more });

describe("the list of booked orders", () => {
  const read = vi.fn(), start = vi.fn();
  beforeEach(() => { read.mockReset().mockResolvedValue(null); start.mockReset().mockResolvedValue(null); connectBooked({ pageId: "p", read, start }); });

  it("comes with the live connection, on this phone's clock, and asks nothing", () => {
    // the phone's clock is ten minutes behind the server's
    const now = Date.now() + 10 * MIN;
    const message = readStaffMessage(JSON.stringify({ type: "booked", now, orders: [server(1, now), server(2, now, { state: "waiting", start: now - MIN })], more: 3 }));
    openedBooked((message as { list: unknown }).list);
    expect(bookedNow()).toMatchObject({ more: 3, rows: [{ id: id(1), name: "Sara", mode: "delivery", state: "done" }, { id: id(2), waiting: true }] });
    expect(Math.abs(bookedNow().rows[0]!.start - (Date.now() + HOUR))).toBeLessThan(1000);
    expect(toStart(bookedNow().rows, Date.now()).map((row) => row.id)).toEqual([id(2)]);
    expect(read).not.toHaveBeenCalled();
    openedBooked(null);
    expect(bookedNow().rows).toEqual([]);
  });

  it("follows each step with no request, and reads the list only for an order it does not know", async () => {
    const now = Date.now();
    openedBooked({ now, orders: [server(1, now, { state: "waiting" })] });
    const step = (more: object) => { const said = readStaffMessage(JSON.stringify({ type: "later", now: Date.now(), id: id(1), ...more })); if (said?.type === "later") stepBooked(said.step); return said; };
    expect(step({ state: "confirmed", doneAt: now, remind: true })).toMatchObject({ remind: true });
    expect(bookedNow().rows[0]).toMatchObject({ state: "done" });
    expect(bookedNow().rows[0]).not.toHaveProperty("waiting");
    step({ state: "confirmed", doneAt: now, started: Date.now() });
    expect(toStart(bookedNow().rows, now + 9 * HOUR)).toEqual([]);
    step({ gone: true });
    expect(bookedNow().rows).toEqual([]);
    expect(read).not.toHaveBeenCalled();
    read.mockResolvedValue({ now: Date.now(), orders: [server(2, Date.now())] });
    step({ id: id(2), state: "waiting" });
    await vi.waitFor(() => expect(bookedNow().rows.map((row) => row.id)).toEqual([id(2)]));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("starts at once, and is due again when the Worker did not take it", async () => {
    const now = Date.now();
    openedBooked({ now, orders: [server(1, now, { start: now - MIN })] });
    start.mockResolvedValueOnce("offline");
    const pressed = startBooked(id(1));
    expect(toStart(bookedNow().rows, now)).toEqual([]);
    expect(await pressed).toBe("offline");
    expect(toStart(bookedNow().rows, now)).toHaveLength(1);
    expect(await startBooked(id(1))).toBeNull();
    expect(bookedNow().rows[0]!.startedAt).toBeGreaterThanOrEqual(now);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("a booked order's times", () => {
  const at = (wall: string) => Date.parse(`${wall}:00+02:00`), zone = "Africa/Cairo", now = at("2027-01-12T20:00");
  it("names the day as people do", () => {
    const say = (wall: string, locale: "en" | "ar" = "en") => dayTime(at(wall), now, locale, false, zone);
    expect(say("2027-01-12T22:30")).toBe("Today, 10:30 PM");
    expect(say("2027-01-13T00:00")).toBe("Tonight, 12:00 AM");
    expect(say("2027-01-13T09:00")).toBe("Tomorrow, 9:00 AM");
    expect(say("2027-01-15T18:30")).toBe("Fri 15, 6:30 PM");
    expect(say("2027-01-13T00:00", "ar")).toMatch(/^الليلة، /);
    expect(say("2027-01-13T09:00", "ar")).toMatch(/^غدًا، /);
  });
  it("counts down to the start, then says how late it is", () => {
    expect(startsText(now + 45 * MIN, now, "en")).toBe("Starts in 45 min");
    expect(startsText(now + 2 * MIN, now, "ar")).toBe("يبدأ بعد دقيقتين");
    expect(startsText(now + 5 * HOUR, now, "en")).toMatch(/^Starts (today|tonight|tomorrow), /);
    expect(startsText(now, now, "en")).toBe("Time to start");
    expect(lateLine(now - 10 * MIN, now, "en")).toBe("It should have started 10 minutes ago");
    expect(dueLine(now + HOUR, now, "en")).toMatch(/^Due (today|tonight|tomorrow), /);
  });
});
