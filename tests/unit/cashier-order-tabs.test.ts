// Which tab each order is in on the cashier's Orders page (apps/owner/screens/counter/orders/tabs.ts): one tab at most, from
// the ring's lists, the phone's order history, what this screen did, the held answers and an order opened from its link.
import { describe, expect, it } from "vitest";
import { buildTabs, collect, keyOf, lostAnswer, overdue, readyParts, RECEIVED_MS, shownAsLinked, type Known } from "../../apps/owner/screens/counter/orders/tabs";
import { leavesText } from "../../apps/owner/screens/counter/orders/words";
import type { PagerOrder } from "../../apps/owner/screens/pager-order";
import type { CounterOrder } from "../../apps/owner/counter-ring/store";
import type { KeptOrder } from "../../apps/owner/order-history/store";

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const order = (n: number, more: Partial<PagerOrder> = {}): PagerOrder => ({ id: id(n), table: String(n), name: `N${n}`, items: [{ n: "Latte", q: 1 }], note: "", truncated: 0, receivedAt: NOW - (100 - n) * 1000, ...more });
const link = (value: PagerOrder) => `/owner/businesses/b/pages/p/pager-devices#order=${Buffer.from(JSON.stringify(value), "utf8").toString("base64url")}`;
const rang = (value: PagerOrder, more: Partial<CounterOrder> = {}): CounterOrder => ({ tag: `pager-${value.table}-1-${value.id}`, title: `Table ${value.table}`, body: "", url: link(value), test: false, at: value.receivedAt, ...more });
const kept = (value: PagerOrder, more: Partial<KeptOrder> = {}) => ({ ...value, k: value.id!, b: "b", p: "p", ...more }) as unknown as KeptOrder;
const known = (more: Partial<Known>): Known => ({ ring: [], handled: [], history: [], records: [], held: [], linked: null, ...more });
const tabs = (more: Partial<Known>, now = NOW) => {
  const built = buildTabs(collect(known(more)), now);
  return { new: built.new.map((entry) => entry.key), making: built.making.map((entry) => entry.key), ready: built.ready.map((entry) => entry.key) };
};

describe("a booked order", () => {
  const due = NOW + 3 * HOUR, start = due - HOUR, far = (n: number, more: Partial<PagerOrder> = {}) => order(n, { mode: "delivery", due, start, readyInMinutes: 45, ...more });
  const later = (more: Partial<Known>, now = NOW) => buildTabs(collect(known(more)), now);
  const row = (n: number, more: object = {}) => ({ ...far(n), key: id(n), pageId: "p", ...more }) as never;
  const list = (...rows: never[]) => ({ readAt: NOW, rows, more: 0 });
  it("waits in Later from its confirm until someone starts on it, then counts from there", () => {
    expect(later({ history: [kept(far(1))] }).new).toHaveLength(1);
    const confirmed = [kept(far(1), { state: "done", doneAt: NOW - HOUR })];
    expect(later({ history: confirmed }).later).toHaveLength(1);
    // held for Undo too
    expect(later({ history: [kept(far(1))], held: [{ id: id(1), action: "done", hold: "held", order: far(1) }] }).later).toHaveLength(1);
    const started = later({ history: confirmed, booked: list(row(1, { state: "done", doneAt: NOW - HOUR, startedAt: NOW - 5 * 60_000 })) });
    expect([started.later, started.making.map((entry) => overdue(entry, NOW))]).toEqual([[], [-40]]);
    // confirmed after its start: the Worker started it with the confirm
    expect(later({ history: [kept(far(1), { state: "done", doneAt: start + 1 })] }, start + 2).making).toHaveLength(1);
  });
  it("comes from the Worker's list when this phone never had it, or had it days ago", () => {
    const tabsNow = later({ booked: list(row(1, { receivedAt: NOW - 72 * HOUR, waiting: true }), row(2, { state: "done", doneAt: NOW - 70 * HOUR, start: start - HOUR }), row(3, { state: "done", doneAt: NOW - 70 * HOUR }),
      row(4, { state: "done", doneAt: NOW - 70 * HOUR, startedAt: NOW - HOUR, readyAt: NOW - 1000 })) });
    expect([tabsNow.new, tabsNow.later, tabsNow.ready].map((tab) => tab.map((entry) => entry.key))).toEqual([[id(1)], [id(2), id(3)], [id(4)]]);
  });
  it("leaves when a list read since no longer has it: cancelled or received on another phone", () => {
    const old = kept(far(1), { receivedAt: NOW - HOUR, state: "done", doneAt: NOW - HOUR } as never);
    expect(later({ history: [old], booked: list() }).later).toEqual([]);
    // one answered as the list was read may not be on it yet
    expect(later({ history: [kept(far(1), { state: "done", doneAt: NOW - 1000 })], booked: list() }).later).toHaveLength(1);
  });
});

describe("tab placement", () => {
  it("puts each order in one tab, whichever sources know it", () => {
    const waiting = order(1), made = order(2), ready = order(3), ignored = order(4), closed = order(5);
    expect(tabs({
      ring: [rang(waiting)], handled: [rang(made), rang(ready)],
      history: [kept(waiting), kept(made, { state: "done", doneAt: NOW - 1000 }), kept(ready, { state: "done", doneAt: NOW - 2000, readyAt: NOW - 500 }),
        kept(ignored, { state: "ignored" }), kept(closed, { state: "done", closedAt: NOW })],
    })).toEqual({ new: [id(1)], making: [id(2)], ready: [id(3)] });
  });

  it("lists New oldest first, keeps quiet orders and those past the ring's lists, and drops what is past its time", () => {
    // order history has every push: more than the ring's fifty, and the quiet ones that never message the app
    const many = Array.from({ length: 60 }, (_, n) => kept(order(n + 1)));
    expect(tabs({ history: [...many].reverse() }).new).toEqual(many.map((row) => row.id));
    expect(tabs({ history: [kept(order(1, { receivedAt: NOW - 13 * HOUR }))] }).new).toEqual([]);
    // one still on the ring's list stays however old it is
    const old = order(2, { receivedAt: NOW - 13 * HOUR });
    expect(tabs({ ring: [rang(old)] }).new).toEqual([id(2)]);
    expect(tabs({ history: [kept(order(3), { state: "done", doneAt: NOW - 3 * HOUR })] }).making).toEqual([]);
  });

  it("keeps a test ring and an order with no id in New", () => {
    const test: CounterOrder = { tag: "pager-test-1", title: "Test", body: "Test ring", url: null, test: true, at: NOW };
    expect(tabs({ ring: [test] }).new).toEqual(["pager-test-1"]);
  });

  it("follows the customer's cancel: the row stays in New until closed", () => {
    const value = order(1);
    const cancelled = kept(value, { state: "cancelled", byGuest: true });
    expect(tabs({ history: [cancelled] })).toEqual({ new: [id(1)], making: [], ready: [] });
    expect(tabs({ history: [cancelled], records: [{ key: keyOf(value), order: value, marks: { closedAt: NOW } }] }).new).toEqual([]);
    // staff's cancel after a confirm leaves every list
    expect(tabs({ history: [kept(value, { state: "cancelled" })] })).toEqual({ new: [], making: [], ready: [] });
    // a cancel heard by this screen counts before the history's mark catches up
    expect(tabs({ history: [kept(value, { state: "done", doneAt: NOW })], records: [{ key: keyOf(value), order: value, marks: { state: "cancelled" } }] }).making).toEqual([]);
  });

  it("opens an order staff cancelled when its notice asks to show it, until it is closed", () => {
    const value = order(1);
    const history = [kept(value, { state: "cancelled" })];
    const entries = collect(known({ history }));
    expect(buildTabs(entries, NOW).new).toEqual([]);
    const linked = shownAsLinked(entries, keyOf(value), NOW);
    expect(tabs({ history, linked })).toEqual({ new: [id(1)], making: [], ready: [] });
    expect(tabs({ history, linked, records: [{ key: keyOf(value), order: value, marks: { closedAt: NOW + 1 } }] }).new).toEqual([]);
    // an order already on a tab, or not cancelled, is left as it is
    expect(shownAsLinked(collect(known({ history: [kept(value, { state: "cancelled", byGuest: true })] })), keyOf(value), NOW)).toBeNull();
    expect(shownAsLinked(collect(known({ history: [kept(value, { state: "ignored" })] })), keyOf(value), NOW)).toBeNull();
  });

  it("follows a held answer: confirmed goes to Making, ignored leaves, and a failed one is back in New with its reason", () => {
    const value = order(1);
    const ring = [rang(value)];
    const held = (action: "done" | "ignore", hold: "held" | "sending" | "failed") => ({ ring, held: [{ id: id(1), action, hold, order: value, ...(hold === "failed" ? { problem: "unsure" as const } : {}) }] });
    expect(tabs(held("done", "held"))).toEqual({ new: [], making: [id(1)], ready: [] });
    expect(tabs(held("done", "sending")).making).toEqual([id(1)]);
    expect(tabs(held("ignore", "held"))).toEqual({ new: [], making: [], ready: [] });
    expect(tabs(held("done", "failed"))).toEqual({ new: [id(1)], making: [], ready: [] });
    expect(buildTabs(collect(known(held("done", "failed"))), NOW).new[0]).toMatchObject({ hold: "failed", problem: "unsure" });
  });

  it("works with no order history: what this screen did places the order", () => {
    const value = order(1);
    const record = (marks: Known["records"][number]["marks"]) => ({ handled: [rang(value, { answeredAt: NOW })], records: [{ key: keyOf(value), order: value, marks }] });
    expect(tabs(record({ state: "done", doneAt: NOW })).making).toEqual([id(1)]);
    expect(tabs(record({ state: "done", doneAt: NOW, gotAt: NOW })).ready).toEqual([id(1)]);
    expect(tabs(record({ state: "done", doneAt: NOW, gotAt: NOW }), NOW + RECEIVED_MS).ready).toEqual([]);
  });

  it("opens an order from its link in the tab it is in, and shows a closed one again until it is closed after", () => {
    const value = order(1);
    const history = [kept(value, { state: "done", doneAt: NOW - 3 * HOUR })];
    expect(tabs({ history, linked: { order: value, at: NOW } }).making).toEqual([id(1)]);
    const closedBefore = [kept(value, { state: "done", closedAt: NOW - 1000 })];
    expect(tabs({ history: closedBefore, linked: { order: value, at: NOW } }).making).toEqual([id(1)]);
    const closedAfter = [kept(value, { state: "done", closedAt: NOW + 1000 })];
    expect(tabs({ history: closedAfter, linked: { order: value, at: NOW } }).making).toEqual([]);
    expect(tabs({ linked: { order: order(2, { cancelled: true }), at: NOW } }).new).toEqual([id(2)]);
  });

  it("puts the order due first at the top of Making and says how late it is", () => {
    const slow = order(1, { readyInMinutes: 20 }), quick = order(2, { readyInMinutes: 5 });
    const history = [kept(slow, { state: "done", doneAt: NOW - 10 * 60_000 }), kept(quick, { state: "done", doneAt: NOW - 60_000 })];
    const making = buildTabs(collect(known({ history })), NOW).making;
    expect(making.map((entry) => entry.key)).toEqual([id(2), id(1)]);
    expect(overdue(making[0]!, NOW)).toBe(-4);
    expect(overdue(making[1]!, NOW + 14 * 60_000)).toBe(4);
  });
});

describe("an answer whose outcome the history never learned", () => {
  const answered = (more: Partial<CounterOrder> = {}) => [rang(order(1), { answeredAt: NOW - 1000, ...more })];
  const lost = (more: Partial<Known>, openedAt = NOW) => collect(known(more)).filter((entry) => lostAnswer(entry, openedAt)).map((entry) => entry.key);

  it("is found when the app opens, and is on no tab until the server says more", () => {
    expect(lost({ handled: answered(), history: [kept(order(1))] })).toEqual([id(1)]);
    expect(tabs({ handled: answered(), history: [kept(order(1))] })).toEqual({ new: [], making: [], ready: [] });
  });

  it("is nothing else: an unanswered order, one with its outcome, one answered since the opening, or one not in the history", () => {
    expect(lost({ handled: [rang(order(1))], history: [kept(order(1))] })).toEqual([]);
    expect(lost({ handled: answered(), history: [kept(order(1), { state: "done", doneAt: NOW })] })).toEqual([]);
    expect(lost({ handled: answered(), history: [kept(order(1))], records: [{ key: id(1), order: order(1), marks: { state: "ignored" } }] })).toEqual([]);
    expect(lost({ handled: answered(), history: [kept(order(1))] }, NOW - 2000)).toEqual([]);
    expect(lost({ handled: answered() })).toEqual([]);
  });
});

describe("an order the customer says they have", () => {
  const made = (n: number, more: Partial<KeptOrder> = {}) => kept(order(n), { state: "done", doneAt: NOW - 20 * 60_000, readyAt: NOW - (10 - n) * 60_000, ...more });
  const ready = (history: KeptOrder[], now = NOW) => buildTabs(collect(known({ history })), now).ready;
  const parts = (history: KeptOrder[], held?: string) => {
    const { waiting, picked } = readyParts(ready(history), held);
    return { waiting: waiting.map((entry) => entry.key), picked: picked.map((entry) => entry.key) };
  };

  it("moves under the orders still waiting, in the order the customers said so", () => {
    const history = [made(1, { gotAt: NOW - 1000 }), made(2), made(3, { gotAt: NOW - 2000 }), made(4)];
    expect(ready(history).map((entry) => entry.key)).toEqual([id(2), id(4), id(3), id(1)]);
    expect(parts(history)).toEqual({ waiting: [id(2), id(4)], picked: [id(3), id(1)] });
  });

  it("keeps its place while it is the one on screen and another waits below it", () => {
    const history = [made(1), made(2, { gotAt: NOW }), made(3), made(4, { gotAt: NOW - 1000 })];
    expect(parts(history, id(2))).toEqual({ waiting: [id(1), id(2), id(3)], picked: [id(4)] });
    // nothing waits below it: it is the first of the section
    expect(parts([made(1), made(2, { gotAt: NOW }), made(4, { gotAt: NOW - 1000 })], id(2))).toEqual({ waiting: [id(1)], picked: [id(2), id(4)] });
  });

  it("leaves five minutes after, also when opened from its notification", () => {
    const value = order(1), history = [made(1, { gotAt: NOW })], linked = { order: value, at: NOW };
    expect(tabs({ history, linked }, NOW + RECEIVED_MS - 1).ready).toEqual([id(1)]);
    expect(tabs({ history, linked }, NOW + RECEIVED_MS)).toEqual({ new: [], making: [], ready: [] });
  });

  it("goes back to waiting after \"Not picked up\", whatever is read later, for the normal Ready time", () => {
    const history = [made(1, { gotAt: NOW, notGotAt: NOW + 1000 })];
    const [entry] = ready(history, NOW + RECEIVED_MS);
    expect([entry!.marks.gotAt, entry!.marks.readyAt]).toEqual([undefined, NOW - 9 * 60_000]);
    expect(ready(history, NOW + 2 * HOUR)).toEqual([]);
    // this screen's own mark, before the history has it, and a later answer that still says the customer has it
    const value = order(1), record = { key: keyOf(value), order: value, marks: { notGotAt: NOW + 1000, gotAt: NOW + 30_000 } };
    expect(buildTabs(collect(known({ history: [made(1, { gotAt: NOW })], records: [record] })), NOW).ready[0]!.marks.gotAt).toBeUndefined();
    // the customer's button was there before Ready: it still waits in Ready, not back in Making
    expect(ready([kept(value, { state: "done", doneAt: NOW - 1000, gotAt: NOW, notGotAt: NOW })])).toHaveLength(1);
  });

  it("counts its minutes down in both languages", () => {
    const at = (left: number, ar: boolean) => leavesText(NOW, NOW + RECEIVED_MS - left, ar);
    expect([300_000, 240_001, 240_000, 120_000, 60_001, 60_000, 0].map((left) => at(left, false))).toEqual([
      "Leaves by itself in 5 min", "Leaves by itself in 5 min", "Leaves by itself in 4 min", "Leaves by itself in 2 min", "Leaves by itself in 2 min",
      "Leaves by itself in less than a minute", "Leaves by itself in less than a minute"]);
    expect([300_000, 180_000, 120_000, 30_000].map((left) => at(left, true))).toEqual([
      "يختفي تلقائيًا بعد 5 دقائق", "يختفي تلقائيًا بعد 3 دقائق", "يختفي تلقائيًا بعد دقيقتين", "يختفي تلقائيًا بعد أقل من دقيقة"]);
  });
});
