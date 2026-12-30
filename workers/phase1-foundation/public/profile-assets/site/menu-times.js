/* Menu times: whether a section or an item is on now (breakfast, lunch, a Ramadan menu), when that ends and when it starts next, worked
   out from the published times on the café's clock, with no server call. The one rule: the guest's page and the Worker
   (src/domain/menu-times.ts) load this file. A time (src/domain/menu-times.ts MenuTime) has week days, hours, first and last dates and the times
   it stops on those dates. Hours that end at or before their start run past midnight and still count as the day they started on, as in
   open-status.js, whose localNow() reads the clock. Excludes sold out, hidden and stopped orders, which always win.
   Tested in tests/unit/menu-times.test.ts. */
(function () {
  'use strict';
  const DAY = 1440, NEAR = 8, FAR = 400;

  /** The ids of the times a product follows, or null for all day: its own (none: all day), else its sections', on while any of them is. */
  function of(product, categories) {
    if (product.times) return product.times.length ? product.times : null;
    const mine = categories.filter((category) => (product.categoryIds || []).includes(category.id));
    return mine.length && mine.every((category) => category.times?.length) ? [...new Set(mine.flatMap((category) => category.times))] : null;
  }

  /** On or off at ms: { on, ends, starts, id, day, min }. ends and starts are minutes from the start of the café's day `day`; ends is null when
   *  it does not end within a week, starts (the next start after now, or after this end) when there is none. min is the café's minute now. id is the time that is on, or that
   *  starts next. No ids, or none the page has: on, all day. */
  function state(times, ids, tz, ms) {
    const now = SiteOpenStatus.localNow(ms, tz), own = times.filter((time) => ids?.includes(time.id));
    const isoDay = (k) => new Date(Date.UTC(now.y, now.m - 1, now.d + k)).toISOString().slice(0, 10);
    const answer = { on: true, ends: null, starts: null, id: null, day: isoDay(0), min: now.min };
    if (!own.length) return answer;
    /** The hours that start on day k: [from, to, id]. */
    const day = (k) => {
      const date = isoDay(k), runs = (time) => !(time.from > date) && !(time.to < date), stopped = times.filter(runs).flatMap((time) => time.stops || []);
      return own.filter((time) => runs(time) && !stopped.includes(time.id) && (!time.days || time.days.includes((now.wd + k + 7 * FAR) % 7)))
        .flatMap((time) => time.hours.map(([start, end]) => [k * DAY + start, k * DAY + (end > start ? end : end + DAY), time.id]));
    };
    const ranges = [];
    for (let k = -1; k <= NEAR; k++) ranges.push(...day(k));
    const merged = [];
    for (const [start, end, id] of ranges.sort((a, b) => a[0] - b[0])) {
      const last = merged[merged.length - 1];
      if (last && start <= last.end) { last.end = Math.max(last.end, end); last.parts.push([start, end, id]); }
      else merged.push({ start, end, parts: [[start, end, id]] });
    }
    const here = merged.find((range) => range.start <= now.min && now.min < range.end);
    answer.on = Boolean(here);
    if (here) {
      if (here.end < NEAR * DAY) answer.ends = here.end;
      answer.id = here.parts.find(([start, end]) => start <= now.min && now.min < end)[2];
      if (answer.ends === null) return answer;
    }
    let next = merged.find((range) => range.start > (here ? here.end : now.min))?.parts[0];
    // a time whose first date is far away, or that another stops for weeks
    for (let k = NEAR + 1; !next && k <= FAR; k++) next = day(k).sort((a, b) => a[0] - b[0])[0];
    if (next) { answer.starts = next[0]; if (!here) answer.id = next[2]; }
    return answer;
  }

  globalThis.SiteMenuTimes = { of, state };
})();
