// Owns each order's record and what it proves: what the cashier's screen and the push showed against what was ordered,
// which orders are missing, doubled or wrong, and the figures of a set of records.
const same = (a, b) => (a ?? "") === (b ?? "");

/** What is wrong with a payload (as pager-push.ts formats it) for this order; empty when nothing is. */
export function contentProblems(expected, payload) {
  const wrong = [];
  if (!same(payload.table, expected.table)) wrong.push("table");
  if (!same(payload.m, expected.mode === "dine_in" ? "" : expected.mode)) wrong.push("mode");
  if (!same(payload.name, expected.name)) wrong.push("name");
  if (!same(payload.ph, expected.phone)) wrong.push("phone");
  if (payload.pr?.t !== expected.total) wrong.push("total");
  const lines = (list, n, q, o) => JSON.stringify(list.map((line) => [line[n], line[q], line[o] ?? []]));
  if (lines(payload.items ?? [], "n", "q", "o") !== lines(expected.items, "name", "quantity", "options") || payload.truncated) wrong.push("items");
  return wrong;
}

export function percentiles(values) {
  if (!values.length) return { n: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]);
  return { n: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: Math.round(sorted.at(-1)) };
}

/** An error or a silence from the system. An order that never got a connection (`net`) is counted apart. */
export const isFailure = (r) => r.status !== undefined && r.status !== 202 && r.status !== 429 && !r.net;
/** A cancel that was answered before the order reached the screen is not a loss there. */
const excused = (r, at) => r.cancelled && (at === undefined);
export const missingScreen = (r, now, after) => r.accepted && !r.screen.length && !excused(r, r.screen[0]) && now - r.tSend > after;
/** Missing at a screen that had a connection, or got one again, and at one the test machine's network kept offline to the end. */
export const missingOffline = (r, now, after) => missingScreen(r, now, after) && Boolean(r.screenOffline) && !r.backAgain;
export const missingConnected = (r, now, after) => missingScreen(r, now, after) && !missingOffline(r, now, after);
/** First reached its screen on a connection opened after the guest's tap: sent as it connected, or asked for (`missed`). */
export const caughtUp = (r) => Boolean(r.screen.length) && (r.screen[0].type === "missed" || r.screen[0].opened > r.tSend);
export const missingPush = (r, now, after) => r.accepted && !r.push.length && !r.cancelled && now - r.tSend > after;
export const duplicateScreen = (r) => r.screenDuplicates > 0;
export const duplicatePush = (r) => r.push.length > 1;

export function summarise(records, now, missingAfter) {
  const done = records.filter((r) => r.status !== undefined);
  const accepted = done.filter((r) => r.accepted);
  const count = (list) => list.reduce((all, key) => (all[key] = (all[key] ?? 0) + 1, all), {});
  const seen = accepted.filter((r) => r.screen.length);
  const from = (list, pick) => percentiles(list.map(pick).filter((v) => v !== undefined && Number.isFinite(v)));
  const screenOf = (list) => ({ fromTap: from(list, (r) => r.screen[0]?.t - r.tSend), after202: from(list, (r) => r.screen[0]?.t - r.tAccept) });
  const pushOf = (list) => ({ fromTap: from(list, (r) => r.push[0] - r.tSend), after202: from(list, (r) => r.push[0] - r.tAccept) });
  const fresh = seen.filter((r) => !r.reconnected), again = seen.filter((r) => r.reconnected);
  const over = (ms) => accepted.filter((r) => r.screen.length ? r.screen[0].t - r.tSend > ms : !r.cancelled && now - r.tSend > ms).length;
  const answered = accepted.filter((r) => !r.cancelled);
  return {
    attempts: done.length, accepted: accepted.length,
    limited429: count(done.filter((r) => r.status === 429).map((r) => r.reason)),
    failures: count(done.filter(isFailure).map((r) => `${r.status}:${r.reason}`)),
    noConnection: count(done.filter((r) => r.net).map((r) => r.reason)),
    problems: count(accepted.flatMap((r) => r.problems)),
    server202Ms: from(accepted, (r) => r.tAccept - r.tSend),
    arrived: {
      ring: from(seen.filter((r) => !caughtUp(r)), (r) => r.screen[0].t - r.tSend),
      catchUp: from(seen.filter(caughtUp), (r) => r.screen[0].t - r.tSend),
      asked: seen.filter((r) => r.screen[0].type === "missed").length,
      after4001: seen.filter((r) => caughtUp(r) && r.screen[0].after === "4001").length,
    },
    screenMs: { ...screenOf(seen), withoutReconnect: screenOf(fresh), after4001Reconnect: screenOf(again) },
    pushMs: { ...pushOf(accepted), screenNeededNoReconnect: pushOf(fresh), screenNeededReconnect: pushOf(again) },
    screenLater: { over2s: over(2000), over5s: over(5000), over10s: over(10_000), over30s: over(30_000) },
    confirmToGuestMs: from(answered.filter((r) => r.tLiveOpen && r.tLiveOpen < r.tConfirm), (r) => r.tGuestConfirmed - r.tConfirm),
    readyToGuestMs: from(answered.filter((r) => r.tLiveOpen && r.tLiveOpen < r.tReady), (r) => r.tGuestReady - r.tReady),
    cancelToScreenMs: from(accepted.filter((r) => r.cancelled), (r) => r.tCancelScreen - r.tCancel),
    cancelToPushMs: from(accepted.filter((r) => r.cancelled), (r) => r.tCancelPush - r.tCancel),
    cancels: { sent: accepted.filter((r) => r.tCancel).length, cancelled: accepted.filter((r) => r.cancelled).length,
      screenNotTold: accepted.filter((r) => r.cancelled && r.screen.length && !r.tCancelScreen).length },
    missingScreen: accepted.filter((r) => missingConnected(r, now, missingAfter)).length,
    missingScreenOffline: accepted.filter((r) => missingOffline(r, now, missingAfter)).length,
    missingPush: accepted.filter((r) => missingPush(r, now, missingAfter)).length,
    duplicateScreen: accepted.filter(duplicateScreen).length, duplicatePush: accepted.filter(duplicatePush).length,
    wrong: accepted.filter((r) => r.wrong.size).length,
    resentAfterReconnect: accepted.reduce((sum, r) => sum + Math.max(0, r.screen.length - 1 - r.screenDuplicates), 0),
    heldNoPush: accepted.filter((r) => r.unrung).length,
    confirmed: answered.filter((r) => r.confirmOk).length,
    notConfirmed: answered.filter((r) => !r.confirmOk && now - r.tSend > missingAfter).length,
    guestSawConfirmed: answered.filter((r) => r.guestConfirmed).length,
    guestNotTold: answered.filter((r) => r.confirmOk && r.guestConfirmed !== true && now - r.tConfirm > missingAfter).length,
    stamps: { asked: answered.filter((r) => r.stampAsked).length, given: answered.filter((r) => r.stampOk).length },
  };
}

/** How one order ended, in one word (or the refusal). */
export function outcome(r, now, missingAfter) {
  if (r.status === undefined) return "no_answer_yet";
  if (r.status === 429) return `limited:${r.reason}`;
  if (!r.accepted) return `${r.net ? "no_connection" : "failed"}:${r.status}:${r.reason}`;
  if (missingScreen(r, now, missingAfter)) return r.screenOffline ? "missing_screen_offline" : "missing_screen";
  if (missingPush(r, now, missingAfter)) return "missing_push";
  if (r.cancelled) return "cancelled";
  if (!r.confirmOk) return "not_confirmed";
  return r.tReady ? "confirmed_ready" : "confirmed";
}

/** One bad order's history, as ms after it was sent. */
export function timeline(r) {
  const after = (t) => t === undefined ? undefined : t - r.tSend;
  return { id: r.id, cafe: r.cafe.i, phase: r.phase, mode: r.order.mode, status: r.status, accepted202: after(r.tAccept), screen: r.screen.map((s) => after(s.t)),
    push: r.push.map(after), confirmTap: after(r.tConfirm), confirmOk: r.confirmOk, guestConfirmed: r.guestConfirmed, cancelTap: after(r.tCancel),
    wrong: [...r.wrong], problems: r.problems, ...(r.dropped ? { note: "dropped by LT_DROP_NTH" } : {}) };
}
