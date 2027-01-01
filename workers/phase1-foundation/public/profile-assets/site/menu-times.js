/* Menu times: whether a section or an item is on now (breakfast, lunch, a Ramadan menu), when that ends and when it starts next, worked
   out from the published times on the café's clock, with no server call. The one rule: the guest's page and the Worker
   (src/domain/menu-times.ts) load this file. A time (src/domain/menu-times.ts MenuTime) has week days, hours, first and last dates and the times
   it stops on those dates. Hours that end at or before their start run past midnight and still count as the day they started on, as in
   open-status.js, whose localNow() reads the clock.
   Special menus: a time with `only` is the whole menu during its hours: what does not follow it is off, all day things too, and is back by
   itself when they end. Outside its hours, and on days it does not run, it changes nothing; a whole business day is hours from the opening
   minute to the same minute ([600, 600]), so a café open past midnight keeps the day's menu until it closes. Where two meet: the one of the
   day that started first, then one with dates before one without, then the shorter span of dates, then the later in the list. Excludes sold out, hidden and stopped orders, which always win.
   Tested in tests/unit/menu-times.test.ts. */
(function () {
  'use strict';
  const DAY = 1440, NEAR = 8, FAR = 400;
  // in a list of times, beside special menus: also served as it always is (an item as its sections, a section all day)
  const USUAL = 'usual';

  /** The ids of the times a product follows, or null for all day: its own (none: all day), else its sections', on while any of them is.
   *  times: the page's, so that what is served all day keeps its place on a special menu ([USUAL, that menu's id]). */
  function of(product, categories, times) {
    const own = product.times;
    if (own && !own.includes(USUAL)) return own.length ? own : null;
    const mine = categories.filter((category) => (product.categoryIds || []).includes(category.id));
    const ids = [...new Set([...(own || []).filter((id) => id !== USUAL), ...(mine.length ? mine.flatMap((category) => (category.times?.length ? category.times : USUAL)) : [USUAL])])];
    if (!ids.includes(USUAL)) return ids;
    const special = ids.filter((id) => times?.some((time) => time.only && time.id === id));
    return special.length ? [USUAL, ...special] : null;
  }

  /** The times that run on a date, less those another one stops on it. */
  function runs(times, date) {
    const dated = times.filter((time) => !(time.from > date) && !(time.to < date)), stopped = dated.flatMap((time) => time.stops || []);
    return dated.filter((time) => !stopped.includes(time.id) && (!time.days || time.days.includes(new Date(date).getUTCDay())));
  }
  /** How many days a special menu's dates span; the smaller wins. One without a first or last date is longer than any, one with neither last. */
  const span = (time) => (time.from && time.to ? (Date.parse(time.to) - Date.parse(time.from)) / 864e5 : time.from || time.to ? 1e9 : 2e9);
  /** The special menus that run on a date, the one that wins first. */
  const specials = (times, date) => runs(times, date).filter((time) => time.only).reverse().sort((a, b) => span(a) - span(b));
  /** A time's hours on day k: [from, to, id]. */
  const hours = (time, k) => time.hours.map(([start, end]) => [k * DAY + start, k * DAY + (end > start ? end : end + DAY), time.id]);
  /** What is left of the ranges outside the others. */
  const outside = (ranges, others) => others.reduce((left, [from, to]) => left.flatMap(([start, end, id]) => [[start, Math.min(end, from), id], [Math.max(start, to), end, id]])
    .filter(([start, end]) => start < end), ranges);

  /** On or off at ms: { on, ends, starts, id, day, min }. ends and starts are minutes from the start of the café's day `day`; ends is null when
   *  it does not end within a week, starts (the next start after now, or after this end) when there is none. min is the café's minute now. id is the time that is on, or that
   *  starts next (null: all day). No ids, or none the page has: on, all day. only, on a page with special menus: the id of the one that runs
   *  now, or null. */
  function state(times, ids, tz, ms) {
    const now = SiteOpenStatus.localNow(ms, tz), own = times.filter((time) => ids?.includes(time.id)), special = times.some((time) => time.only);
    const always = !own.length || ids.includes(USUAL);
    const isoDay = (k) => new Date(Date.UTC(now.y, now.m - 1, now.d + k)).toISOString().slice(0, 10);
    const answer = { on: true, ends: null, starts: null, id: null, day: isoDay(0), min: now.min };
    if (always && !special) return answer;
    /** The hours the special menus of day k take. Hours last a day at most, so only the day before and the day after can meet them. */
    const kept = {}, taken = (k) => (kept[k] ||= special ? specials(times, isoDay(k)).flatMap((time) => hours(time, k)) : []);
    /** What is served of this from day k: [from, to, id]. */
    const day = (k) => {
      const usual = [...(always ? [[k * DAY, (k + 1) * DAY, null]] : []), ...runs(times, isoDay(k)).filter((time) => !time.only && own.includes(time)).flatMap((time) => hours(time, k))];
      if (!special) return usual;
      const menus = taken(k).reduce((list, range) => [...list, ...outside([range], [...taken(k - 1), ...list])], []);
      return [...outside(usual, [k - 1, k, k + 1].flatMap(taken)), ...menus.filter(([, , id]) => own.some((time) => time.id === id))];
    };
    const ranges = [];
    for (let k = -1; k <= NEAR; k++) ranges.push(...day(k));
    const merged = [];
    for (const [start, end, id] of ranges.sort((a, b) => a[0] - b[0])) {
      const last = merged[merged.length - 1];
      if (last && start <= last.end) { last.end = Math.max(last.end, end); last.parts.push([start, end, id]); }
      else merged.push({ start, end, parts: [[start, end, id]] });
    }
    if (special) answer.only = [...taken(-1), ...taken(0)].find(([start, end]) => start <= now.min && now.min < end)?.[2] ?? null;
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

  globalThis.SiteMenuTimes = { of, state, specials, span, hours, USUAL };
})();
