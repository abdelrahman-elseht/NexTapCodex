/* When a guest's order can be sent: the one rule for the guest page, the Worker and the owner app. A classic script on
   the page, and a side-effect import elsewhere (typed: src/domain/order-rule.ts). open-status.js must run first: its
   state() is the only hours logic. No DOM here; guest behaviour is not in this file yet.

   SiteOrderRule(plan, stops, mode, nowMs, pickupWall) -> { ok, why, state, from, last }

   plan: null or undefined (every type always open), or { on: 1, tz, m, o? }
     tz  the cafe's time zone (IANA)
     m   { dine_in?, delivery?, pickup? }, each { w, x, own? } with w and x as in open-status.js (buffers, own hours and
         closed days already worked out; x the most specific first). own: 1 marks a type with its own times, which a live
         "open" schedule does not open. A type missing from m is always open (a live "closed" schedule still closes it).
     o   the live open or closed schedule, [open 0 or 1, end in ms since epoch, end as cafe time "YYYY-MM-DDTHH:MM"];
         ignored from its end on.
   stops: null, or { dine_in?, delivery?, pickup? }, each { from, until } in ms since epoch, until null for no end. In
     force from `from` up to, not including, `until`. A stop counts only on a page with a plan.
   mode: 'dine_in', 'delivery' or 'pickup'. nowMs: ms since epoch.
   pickupWall: the pickup time, cafe time "YYYY-MM-DDTHH:MM" (the cart's picker value); used only for pickup.

   ok     the order can be sent now.
   why    null when ok, else 'stopped', 'hours' (closed now) or 'pickup' (closed at the pickup time).
   state  { open, at, wd } as open-status.js words() takes it (at: minutes from the start of the cafe's today, or null):
          open now     { open: true, at: closing }
          just closed  ok with open false: the 5 minutes' grace; at is the next opening
          'hours'      { open: false, at: next opening }
          'stopped'    { open: true, at: when the stop ends } if the type is open then; else { open: false, at: its next
                       opening }; at null for a stop with no end
          pickup (not stopped), and no plan: { open: true, at: null }
   from   when not ok, ms at which orders are taken again; null if not known, and for 'pickup'.
   last   when ok, the ms from which orders are refused (closing plus the grace); null if no closing is in sight, and
          for pickup.

   Order: stop, then the live schedule, then the type's windows. Pickup is judged by its pickup time (the closing minute
   counts, no grace), and with no time (a booking) is accepted; a stop blocks it either way.
   Tested in tests/unit/site-order-rule.test.ts. */
(function () {
  'use strict';
  const MINUTE = 60000, DAY = 1440 * MINUTE, GRACE = 5 * MINUTE;
  const ALWAYS = { open: true, at: null };

  globalThis.SiteOrderRule = function (plan, stops, mode, nowMs, pickupWall) {
    const result = (ok, why, state, from = null, last = null) => ({ ok, why, state, from, last });
    if (!plan) return result(true, null, ALWAYS);
    const { state, localNow } = globalThis.SiteOpenStatus;
    // The cafe's clock written as UTC milliseconds: all the hours arithmetic below is on that clock.
    const wall = (ms) => { const n = localNow(ms, plan.tz); return Date.UTC(n.y, n.m - 1, n.d, 0, n.min); };
    const now = wall(nowMs), today = now - (now % DAY);
    const type = plan.m[mode];
    // Still read for the grace after its end; from its end on, openAt's times are past it.
    const live = plan.o && nowMs - GRACE < plan.o[1] ? plan.o : null;
    const liveEnd = live ? Date.parse(`${live[2]}Z`) : 0;
    // { open, at } at the cafe time t, at being the closing or next opening on the same clock: the windows alone, then
    // with the live schedule over them.
    const windows = (t) => {
      if (!type) return ALWAYS;
      const s = state({ tz: 'UTC', w: type.w, x: type.x }, t);
      return { open: s.open, at: s.at === null ? null : t - (t % DAY) + s.at * MINUTE };
    };
    const openAt = (t) => {
      if (!(t < liveEnd) || (live[0] && type?.own)) return windows(t);
      const after = windows(liveEnd);
      return live[0] ? { open: true, at: after.open ? after.at : liveEnd } : { open: false, at: after.open ? liveEnd : after.at };
    };
    const say = ({ open, at }) => ({ open, at: at === null ? null : (at - today) / MINUTE, wd: new Date(now).getUTCDay() });
    // A time on the cafe's clock back to ms since epoch, across a daylight saving change too.
    const instant = (t) => {
      if (t === null) return null;
      const guess = nowMs - (nowMs % MINUTE) + t - now;
      return guess + t - wall(guess);
    };

    const stop = stops?.[mode];
    if (stop && stop.from <= nowMs && (stop.until === null || nowMs < stop.until)) {
      if (stop.until === null) return result(false, 'stopped', say({ open: false, at: null }));
      const end = wall(stop.until), then = openAt(end);
      return result(false, 'stopped', say(then.open ? { open: true, at: end } : then), then.open ? stop.until : instant(then.at));
    }
    if (mode === 'pickup') {
      const t = Date.parse(`${pickupWall}Z`);
      // No time (NaN) is a booking request.
      const ok = Number.isNaN(t) || openAt(t).open || openAt(t - MINUTE).open;
      return result(ok, ok ? null : 'pickup', ALWAYS);
    }
    const current = openAt(now);
    if (current.open) return result(true, null, say(current), null, current.at === null ? null : instant(current.at) + GRACE);
    const before = openAt(wall(nowMs - GRACE));
    if (before.open) return result(true, null, say(current), null, instant(before.at) + GRACE);
    return result(false, 'hours', say(current), instant(current.at));
  };
})();
