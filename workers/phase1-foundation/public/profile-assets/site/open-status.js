/* Open status: the hero's "Open now, until 5:00 PM" line, the Opening hours band's top line and the pen around its row for today, worked out on the
   guest's phone from the café's hours, with no server call. The hours ride on the hero's status line as data-hours
   (built by src/profile-ui/site/opening-schedule.ts): tz, the café's time zone; w, weekly [weekday (0 Sunday), start
   minute, end minute], an end at or before the start closing after midnight; x, special dates [from, to, [[start, end]]],
   no hours meaning closed all day; the first entry that
   covers a date wins, so they come the most specific first. The line is checked again every 30 seconds and when the tab comes back, so a page
   left open across closing time turns to Closed by itself. order-times.js (ordering times) reads state() and localNow().
   Tested in tests/unit/site-open-status.test.ts. */
(function () {
  'use strict';
  const DAY = 1440;
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const COPY = {
    en: { open: 'Open now', closed: 'Closed now', until: 'until {t}', openUntil: 'Open until {t}', opens: 'opens {d}at {t}', tomorrow: 'tomorrow ',
      days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], am: 'AM', pm: 'PM' },
    ar: { open: 'مفتوح الآن', closed: 'مغلق الآن', until: 'حتى {t}', openUntil: 'مفتوح حتى {t}', opens: 'يفتح {d}الساعة {t}', tomorrow: 'غدًا ',
      days: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'], am: 'ص', pm: 'م' },
  };
  const formats = {};

  /** The café's own date, weekday and minute of the day at the instant ms. */
  function localNow(ms, tz) {
    const format = formats[tz] || (formats[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
    const p = {};
    for (const part of format.formatToParts(ms)) p[part.type] = part.value;
    return { y: +p.year, m: +p.month, d: +p.day, wd: WEEKDAYS.indexOf(p.weekday), min: (+p.hour % 24) * 60 + +p.minute };
  }

  const isoDay = (now, offset) => new Date(Date.UTC(now.y, now.m - 1, now.d + offset)).toISOString().slice(0, 10);

  /** Open or closed at ms: { open, at } where at is the closing minute (open) or the next opening minute (closed),
   *  counted from the start of the café's today; at is null when it does not close or open again within a week; row is the
   *  weekday whose hours count now. */
  function state(data, ms) {
    const now = localNow(ms, data.tz);
    const ranges = [];
    for (let k = -2; k <= 8; k++) {
      const date = isoDay(now, k);
      const special = (data.x || []).find((entry) => entry[0] <= date && date <= entry[1]);
      const hours = special ? special[2] : (data.w || []).filter((entry) => entry[0] === (now.wd + k + 7) % 7).map((entry) => [entry[1], entry[2]]);
      for (const [start, end] of hours) ranges.push([k * DAY + start, k * DAY + (end > start ? end : end + DAY)]);
    }
    // whose hours these are: a café open past midnight is still on yesterday's row until it closes
    const on = ranges.filter((range) => range[0] <= now.min && now.min < range[1]).reduce((last, range) => Math.max(last, Math.floor(range[0] / DAY)), -Infinity);
    const row = (now.wd + (on === -Infinity ? 0 : on) + 7) % 7;
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const range of ranges) {
      const last = merged[merged.length - 1];
      if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
      else merged.push(range.slice());
    }
    const current = merged.find((range) => range[0] <= now.min && now.min < range[1]);
    if (current) return { open: true, at: current[1] >= 8 * DAY ? null : current[1], wd: now.wd, row };
    const next = merged.find((range) => range[0] > now.min);
    return { open: false, at: next ? next[0] : null, wd: now.wd, row };
  }

  function clock(minute, c) {
    const m = ((minute % DAY) + DAY) % DAY;
    const h = Math.floor(m / 60);
    return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? c.am : c.pm}`;
  }

  /** { status, detail, line }: the hero's two parts and the hours band's one line. */
  function words(s, lang) {
    const c = COPY[lang === 'ar' ? 'ar' : 'en'];
    if (s.open) {
      const detail = s.at === null ? '' : c.until.replace('{t}', clock(s.at, c));
      return { status: c.open, detail, line: s.at === null ? c.open : c.openUntil.replace('{t}', clock(s.at, c)) };
    }
    if (s.at === null) return { status: c.closed, detail: '', line: c.closed };
    const dayOffset = Math.floor(s.at / DAY);
    const day = dayOffset === 0 ? '' : dayOffset === 1 ? c.tomorrow : `${c.days[(s.wd + dayOffset) % 7]} `;
    const detail = c.opens.replace('{d}', day).replace('{t}', clock(s.at, c));
    return { status: c.closed, detail, line: `${c.closed} · ${detail}` };
  }

  globalThis.SiteOpenStatus = { state, words, localNow };
  if (typeof document === 'undefined') return;
  const hero = document.querySelector('[data-hours]');
  if (!hero) return;
  let data;
  try { data = JSON.parse(hero.getAttribute('data-hours')); new Intl.DateTimeFormat('en', { timeZone: data.tz }); } catch { return; }
  const lang = document.documentElement.lang;

  // The pen circles the row of the café's own day in Opening hours; nothing is written while the day stays the same.
  let penned = -1;
  function circle(day) {
    if (day === penned) return;
    penned = day;
    const rows = [...document.querySelectorAll('.hours-row')], today = rows.find((one) => one.dataset.days?.includes(day));
    rows.forEach((one) => { one.classList.toggle('is-today', one === today); one.querySelector('.hours-pen')?.remove(); one.removeAttribute('aria-current'); });
    today?.setAttribute('aria-current', 'date');
    today?.insertAdjacentHTML('beforeend', '<svg class="hours-pen" viewBox="0 0 340 74" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M46 14C120 2 262 1 312 14C346 24 338 56 292 64C214 76 74 74 28 60C-2 50 2 24 44 12C92 1 176 3 226 7"/></svg>');
  }

  function paint() {
    const now = state(data, Date.now()), w = words(now, lang);
    const parts = hero.querySelectorAll('span');
    // the stars share this line: with a day in it the English words are cut short ("Closed, opens Wed 10:30 AM") so both stay on it
    const far = lang === 'ar' ? null : /^opens (tomorrow|\w+day) at (.+)$/.exec(w.detail);
    if (parts[0]) parts[0].textContent = far ? 'Closed' : w.status;
    if (parts[1]) { parts[1].textContent = far ? `opens ${far[1].replace(/^([A-Z]\w\w)\w*/, '$1')} ${far[2]}` : w.detail; parts[1].hidden = !w.detail; }
    hero.classList.toggle('is-shut', !now.open);
    circle(now.row);
    document.querySelectorAll('[data-open-line]').forEach((line) => { line.textContent = w.line; });
    // the menu page says it on top while closed (catalog.js)
    const was = globalThis.SiteOpenNow;
    if (was?.open === now.open && was.detail === w.detail) return;
    globalThis.SiteOpenNow = { open: now.open, detail: w.detail };
    dispatchEvent(new Event('nextap:open'));
  }
  paint();
  setInterval(paint, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') paint(); });
  addEventListener('pageshow', paint);
})();
