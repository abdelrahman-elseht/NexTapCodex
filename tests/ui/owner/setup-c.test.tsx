import { describe, expect, it } from "vitest";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { emptyStatuses } from "@/apps/owner/screens/onboarding/types";
import { firstPick, halfSet, longDayLine, restLine, valueOf, weekLine, writeHours } from "@/apps/owner/screens/setup/screens/hours-pick";
import { branchMissing, heldKey, holdWifi, nothingHeld, readHeld, unfinishedChanges, writeHeld } from "@/apps/owner/screens/setup/screens/reach-held";
import { addEntries, groupsOf, mainBoxes, numberIn, numberToCheck, spaced, statusesAfter, writeAddress, writeMain } from "@/apps/owner/screens/setup/screens/reach-contacts";
import { contactEntries, newContactEntry } from "@/workers/phase1-foundation/src/domain/profile-contacts";

const empty = () => ({
  language: "en", businessName: "Dar El Bon", location: "Maadi", contact: { phone: "" }, actions: { directions: "" },
  openingHours: [], socialLinks: [], payments: [], branches: [],
}) as unknown as ProfileModel;
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const times = (start: string, end: string) => ({ open: true, start, end });
const allWeek = () => writeHours(empty(), empty(), { days: EVERY, value: times("08:00", "01:00") });

describe("new setup, hours", () => {
  it("opens with every day picked and no time the owner did not set", () => {
    expect(firstPick(empty())).toEqual({ days: EVERY, value: { open: true, start: "", end: "" } });
    expect(weekLine(empty(), "en")).toBe("Not set yet");
  });

  it("saves nothing while only one of the two times is set", () => {
    const pick = { days: EVERY, value: times("08:00", "") };
    const before = empty();
    expect(halfSet(pick)).toBe(true);
    expect(writeHours(before, before, pick)).toBe(before);
  });

  it("writes the picked days on Cairo's clock and says the week, Saturday first", () => {
    const week = allWeek();
    expect(week.openingWeek?.timezone).toBe("Africa/Cairo");
    expect(weekLine(week, "en")).toBe("Every day, 8 AM to 1 AM");
    const friday = writeHours(week, week, { days: [4], value: times("14:00", "01:00") });
    expect(weekLine(friday, "en")).toBe("Sat to Thu, 8 AM to 1 AM; Friday, 2 PM to 1 AM");
    expect(weekLine(friday, "ar")).toContain("الجمعة");
    // the days that share their hours are the ones picked next time
    expect(firstPick(friday).days).toEqual([0, 1, 2, 3, 5, 6]);
    expect(valueOf(friday, 4)).toMatchObject({ start: "14:00" });
  });

  it("says what unticked days keep, so unticking never reads as closing", () => {
    expect(restLine(allWeek(), EVERY, "en")).toBe("");
    expect(restLine(allWeek(), [0, 1, 2, 3, 4, 6], "en")).toBe("Unticked days stay as they are: Saturday, 8 AM to 1 AM.");
    // with no hours yet, whatever is left out ends up closed
    expect(restLine(empty(), [0, 1, 2, 3, 6], "en")).toBe("Unticked days will show as closed: Saturday, Friday.");
  });

  it("says a day of 20 hours or more out loud", () => {
    expect(longDayLine(times("21:00", "21:00"), "en")).toContain("Open 24 hours");
    expect(longDayLine(times("22:00", "21:00"), "en")).toContain("Open 23 hours");
    expect(longDayLine(times("08:00", "01:00"), "en")).toBe("");
  });

  it("keeps the other days when the picked ones close, and has no hours when none is open", () => {
    const week = allWeek();
    const closed = writeHours(week, week, { days: [4], value: { open: false, start: "08:00", end: "01:00" } });
    expect(weekLine(closed, "en")).toBe("Sat to Thu, 8 AM to 1 AM; Friday, Closed");
    const never = writeHours(week, week, { days: EVERY, value: { open: false, start: "08:00", end: "01:00" } });
    expect(never.openingHours).toEqual([]);
    expect(never.openingWeek).toBeUndefined();
  });
});

describe("new setup, how people reach you", () => {
  const typed = () => writeMain(empty(), "both", "01001234567");

  it("has one box until calls and WhatsApp differ", () => {
    expect(mainBoxes(empty())).toEqual([{ key: "both", value: "" }]);
    expect(mainBoxes(typed()).map((box) => box.key)).toEqual(["both"]);
    expect(mainBoxes(writeMain(typed(), "whatsapp", "01198765432")).map((box) => box.key)).toEqual(["calls", "whatsapp"]);
  });

  it("gives a mobile WhatsApp, not a landline", () => {
    const kinds = (model: ProfileModel) => contactEntries(model).map((entry) => entry.kind).filter((kind) => kind !== "location");
    expect(kinds(typed())).toEqual(["mobile", "whatsapp"]);
    expect(kinds(writeMain(empty(), "both", "0225251234"))).toEqual(["mobile"]);
  });

  it("gives WhatsApp back when a hotline is corrected to a mobile", () => {
    const corrected = writeMain(writeMain(empty(), "both", "19011"), "calls", "01001234567");
    expect(mainBoxes(corrected)).toEqual([{ key: "both", value: "01001234567" }]);
  });

  it("reads what is typed, and shows a mobile in three groups of digits", () => {
    expect(numberIn("both", "010 0123 4567")).toEqual({ value: "01001234567" });
    expect(numberIn("both", "  ")).toEqual({ value: "" });
    for (const short of ["12", "123", "1234", "0100", "010012345"]) expect(numberIn("both", short), short).toHaveProperty("problem");
    // Egypt's hotlines are five digits
    expect(numberIn("both", "19011")).toEqual({ value: "19011" });
    expect(spaced("01001234567")).toBe("010 0123 4567");
    expect(spaced("+201001234567")).toBe("010 0123 4567");
    expect(spaced("0225251234")).toBe("0225251234");
  });

  it("groups what is added, the main number staying in its box", () => {
    const added = addEntries(typed(), [newContactEntry("vodafone-cash", "01001234567"), newContactEntry("instagram", "https://www.instagram.com/darelbon/"), newContactEntry("mobile", "01198765432")]);
    const groups = groupsOf(added);
    expect(groups.pay.map((entry) => entry.kind)).toEqual(["vodafone-cash"]);
    expect(groups.follow.map((entry) => entry.kind)).toEqual(["instagram"]);
    expect(groups.numbers.map((entry) => entry.value)).toEqual(["01198765432"]);
    expect(mainBoxes(added)).toEqual([{ key: "both", value: "01001234567" }]);
  });

  it("writes the address and leaves unsure numbers unsure until confirmed", () => {
    const placed = writeAddress(typed(), "12 Road 9, Maadi");
    expect(placed.addressText).toBe("12 Road 9, Maadi");
    expect(statusesAfter({ ...emptyStatuses(), phone: "unsure" }, placed)).toMatchObject({ phone: "unsure", whatsapp: "ok", address: "ok" });
    expect(statusesAfter({ ...emptyStatuses(), phone: "ok" }, empty())).toMatchObject({ phone: "empty", address: "empty" });
  });
});

describe("new setup, a branch that is not finished", () => {
  const branch = (name: string, address: string, directionsHref = "") => ({ name, address, directionsHref });
  const memory = () => {
    const items = new Map<string, string>();
    return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); }, removeItem: (key: string) => { items.delete(key); } };
  };

  it("says what is missing or wrong", () => {
    expect(branchMissing(empty(), branch("Zamalek", ""), "en")).toBe("Type the branch's address.");
    expect(branchMissing(empty(), branch("", "Road 9"), "en")).toBe("Type the branch's name.");
    expect(branchMissing(empty(), branch("", "", "maps"), "en")).toBe("Type the branch's name and address.");
    expect(branchMissing(empty(), branch("Zamalek", "Road 9", "maps"), "en")).toBe("The map link must start with https://.");
    expect(branchMissing(empty(), branch("Zamalek", "Road 9"), "en")).toBeNull();
    expect(branchMissing(empty(), branch("Zamalek", ""), "ar")).toBe("اكتب عنوان الفرع.");
  });

  it("keeps what was typed for the next visit, and nothing once there is nothing to keep", () => {
    const store = memory(), key = heldKey("biz", "page");
    writeHeld(store, key, { ...nothingHeld(), branch: branch("Zamalek", "", "not a link"), typed: { both: "0100" } });
    expect(readHeld(store, key)).toMatchObject({ branch: branch("Zamalek", "", "not a link"), typed: { both: "0100" } });
    writeHeld(store, key, { ...nothingHeld(), branch: branch("", ""), wifi: { ssid: "Dar El Bon", password: "12345678" } });
    expect(store.items.size).toBe(0);
  });

  it("applies a held change only to the branch it was made on", () => {
    const changed = { 0: { was: branch("Zamalek", "26 July St"), next: branch("Zamalek", "") } };
    const page = (name: string, address: string) => ({ ...empty(), branches: [branch(name, address)] });
    expect(unfinishedChanges(page("Zamalek", "26 July St"), changed)).toEqual([[0, branch("Zamalek", "")]]);
    expect(unfinishedChanges(page("Dokki", "Mossadak St"), changed)).toEqual([]);
    expect(unfinishedChanges(empty(), changed)).toEqual([]);
  });
});

describe("new setup, what is too short to publish", () => {
  const list = (model: ProfileModel) => contactEntries(model).map((entry) => entry.kind);

  it("points to a number typed and not taken, or one already on the page", () => {
    expect(numberToCheck(empty(), { both: "123" }, "en")).toBe("This number looks too short. Check it.");
    expect(numberToCheck(writeMain(empty(), "both", "01001234567"), {}, "en")).toBeNull();
    expect(numberToCheck(writeMain(empty(), "both", "19011"), {}, "en")).toBeNull();
    expect(numberToCheck(writeMain(empty(), "both", "123"), {}, "en")).toBe("This number looks too short. Check it.");
    const extra = addEntries(writeMain(empty(), "both", "01001234567"), [newContactEntry("mobile", "123")]);
    expect(list(extra)).toContain("mobile");
    expect(numberToCheck(extra, {}, "ar")).toBe("الرقم يبدو ناقصًا. راجعه.");
    // text typed for a box that is no longer there is not held against the page
    expect(numberToCheck(writeMain(empty(), "both", "01001234567"), { calls: "12" }, "en")).toBeNull();
  });

  it("does not take a number of only zeros, typed or already on the page, as the only number", () => {
    expect(numberIn("both", "0000000000")).toEqual({ problem: "number" });
    expect(numberToCheck(empty(), { both: "0000000000" }, "en")).toBe("Check this number.");
    for (const contact of [{ phone: "0000000000" }, { phone: "", whatsapp: "https://wa.me/200000000000" }]) {
      expect(numberToCheck({ ...empty(), contact } as ProfileModel, {}, "en"), JSON.stringify(contact)).toBe("Check this number.");
    }
  });

  it("never leaves a network without a password on the page while one is being typed", () => {
    const open = holdWifi(empty(), { ssid: "Dar El Bon", password: "" });
    expect(open.wifi).toMatchObject({ ssid: "Dar El Bon" });
    expect(holdWifi(open, { ssid: "Dar El Bon", password: "abc" }).wifi).toBeUndefined();
    const locked = holdWifi(empty(), { ssid: "Dar El Bon", password: "12345678" });
    expect(holdWifi(locked, { ssid: "Dar El Bon", password: "abc" })).toBe(locked);
    expect(holdWifi(empty(), { ssid: "Dar El Bon", password: "abc" }).wifi).toBeUndefined();
  });
});
