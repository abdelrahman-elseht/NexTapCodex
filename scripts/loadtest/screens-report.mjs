// Owns the judgement of the real cashier pages (screens.mjs): from what each page showed for each order, what was missing,
// doubled, came back or wrong, the timings by device and the Late badges. No browser here.
import { percentiles } from "./record.mjs";

export function judgePages(screens) {
  const s = screens.run.s;
  const all = [...screens.orders.values()].filter((o) => o.record.accepted && !o.background);
  const stayed = all.filter((o) => !o.record.cancelled);
  const ids = (list) => list.map((o) => o.id);
  const from = (list, pick) => percentiles(list.map(pick).filter((v) => Number.isFinite(v)));
  const pages = [...screens.pages.values()];
  const devices = [["all", () => true], ...[...new Set(pages.map((one) => one.device))].map((device) => [device, (n) => pages.find((one) => one.n === n)?.device === device])];
  const timings = (list) => ({
    "guest tap → first sign on the page": from(list.filter((o) => !o.delayed), (o) => firstSign(o) - o.record.tSend),
    "guest tap → card in New (New was open)": from(list.filter((o) => !o.delayed && screens.newWasOpen(o)), (o) => o.firstNew - o.record.tSend),
    "guest tap → on the red screen": from(list.filter((o) => !o.delayed), (o) => o.ring - o.record.tSend),
    "guest tap → notification": from(list.filter((o) => !o.delayed), (o) => o.note - o.record.tSend),
    "Confirm → gone from New (painted)": from(list, (o) => o.confirmShown?.painted - o.confirmShown?.from),
    "Ready → gone from Making (painted)": from(list, (o) => o.readyShown?.painted - o.readyShown?.from),
    "guest cancel → shown on the page": from(list, (o) => o.cancelShown - o.record.tCancel),
    "guest cancel → shown (New was open)": from(list.filter((o) => o.cancelShown && screens.newOpen(o, o.record.tCancel, o.cancelShown)), (o) => o.cancelShown - o.record.tCancel),
  });
  const buckets = [["0-9 open", 0, 9], ["10-24 open", 10, 24], ["25 or more open", 25, Infinity]];
  const lateMs = s.pageLateMin * 60_000;
  const late = screens.lates.map(({ id, kind, arrived }) => {
    const o = screens.orders.get(id), sent = o.record.tSend;
    const after = (t, base) => t === undefined ? null : Math.round(t - base);
    const counted = (t) => t === undefined ? "badge never seen" : arrived === undefined ? undefined
      : t - arrived < 10_000 ? "the order's time" : Math.abs(t - arrived - lateMs) < 10_000 ? "its arrival at the page" : "unclear";
    return { id, page: o.page + 1, kind, arrivedAfterOrderMs: after(arrived ?? o.firstNew, sent), badgeInNewAfterOrderMs: after(o.lateNew, sent), badgeOnRingAfterOrderMs: after(o.lateRing, sent),
      ...(kind === "delayed" ? { newCountsFrom: counted(o.lateNew), ringCountsFrom: o.ring === undefined ? "not on the red screen" : counted(o.lateRing) } : {}) };
  });
  return {
    pages: screens.pages.size, devices: pages.map((one) => one.device), lateMinutes: s.pageLateMin, orders: all.length, cancelled: all.length - stayed.length,
    mostOpenCards: pages.map((one) => one.max),
    missing: ids(all.filter((o) => firstSign(o) === undefined && !(o.record.cancelled && o.cancelShown === undefined))),
    noCardWithNewOpen: ids(all.filter((o) => !o.firstNew && !o.record.cancelled && screens.newWasOpen(o))),
    newNotOpen: all.filter((o) => !o.delayed && o.record.screen.length && !screens.newWasOpen(o)).length,
    duplicates: all.filter((o) => o.dups.length).map((o) => ({ id: o.id, where: o.dups })),
    cameBack: ids(all.filter((o) => o.back)),
    wrong: all.filter((o) => o.wrong.size).map((o) => ({ id: o.id, what: [...o.wrong] })),
    ringNotTriggered: ids(stayed.filter((o) => !screens.rang(o))),
    noNotification: ids(stayed.filter((o) => !o.note)),
    cancelNotShown: ids(all.filter((o) => o.record.cancelled && o.firstNew && !o.cancelShown)),
    notConfirmedByPage: ids(stayed.filter((o) => !o.record.confirmOk)),
    notSeenInMaking: ids(stayed.filter((o) => o.readyGaveUp && !o.making)),
    notReady: stayed.filter((o) => o.record.confirmOk && !o.readyShown).map((o) => ({ id: o.id, why: o.readyGaveUp ?? "not reached" })),
    timingsMs: Object.fromEntries(devices.map(([device, on]) => [device, timings(all.filter((o) => on(o.page)))])),
    responsiveness: devices.flatMap(([device, on]) => buckets.map(([name, low, high]) => {
      const within = (e) => e.open >= low && e.open <= high && on(e.page);
      return { device, openCards: name,
        longTaskMs: percentiles(screens.long.filter(within).map((e) => e.ms)),
        confirmToPaintMs: from(all.filter((o) => o.confirmShown && within({ ...o.confirmShown, page: o.page })).map((o) => o.confirmShown), (e) => e.painted - e.from),
        tabSwitchToPaintMs: from(screens.tabs.filter(within), (e) => e.painted - e.from) };
    })),
    late,
    backgroundTab: screens.hidden,
    ...(screens.dropped.length ? { droppedOnPurpose: screens.dropped } : {}),
    confirmPressedAgain: screens.pressedAgain,
    errors: screens.stray.slice(0, 30),
    screenshots: [...screens.pages.values()].filter((one) => one.shotAt).map((one) => `cashier-page-${one.n + 1}.png`),
  };
}

export function firstSign(o) {
  const times = [o.ring, o.firstNew, o.counted].filter((t) => t !== undefined);
  return times.length ? Math.min(...times) : undefined;
}
