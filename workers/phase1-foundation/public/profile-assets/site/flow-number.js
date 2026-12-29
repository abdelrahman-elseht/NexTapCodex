
// <flow-number> (NumberFlow, lite). Defined before the page scripts, so every number upgrades when it is created.
// value (attribute): changes animate. trend (attribute): "1" up, "-1" down, "0" digit order; default follows the change.
// Unchanged digits never move. format (property): Intl options, set once after the element is in the page.
// One element per digit: a reel whose text is 0..9 twice, one digit per line. It moves by its own height (a line is 5% of
// it): Safari rounds a zoomed line to whole pixels, so steps of 1em left the high digits cut in two.
// Numbers that are off-screen only record the new value; they draw when they scroll in.
const FLOW_CSS = ':host{display:inline-flex;align-items:center;font-variant-numeric:proportional-nums;white-space:nowrap;contain:layout style;position:relative;top:var(--flow-drop,.11em)}'
  // each slot is as wide as its own digit (an invisible sizer), so "1" never leaves a gap; the reel is centred over it
  + '.slot{display:inline-block;position:relative;height:1em;line-height:1em;overflow:hidden;overflow-x:visible;overflow-y:clip;transition:width .65s}'
  + '.sz{display:inline-block;visibility:hidden;line-height:1em}'
  + '.reel{position:absolute;left:50%;top:0;text-align:center;white-space:pre;line-height:1em;transition:transform .65s cubic-bezier(.16,1,.3,1)}'
  + '.snap .reel{transition:none}'
  + '.w{display:inline-flex;align-items:flex-start}'
  + '.sym{display:inline-block;height:1em;line-height:1em}'
  + '.reel,.sym{translate:0 var(--flow-dip)}'
  + '.w::before{content:var(--flow-base)}'
  // At rest a number is its plain digits (the sizers); the reels are there only while it rolls. Safari's engine drew every
  // resting reel anew on each frame of whatever moved around it, and could leave a roll drawn halfway.
  + '.w:not(.roll) .reel{display:none}.w:not(.roll) .sz{visibility:visible;translate:0 var(--flow-dip)}'
  + '@media (prefers-reduced-motion:reduce){.reel{transition:none}}';
const FLOW_SHEET = new CSSStyleSheet();
FLOW_SHEET.replaceSync(FLOW_CSS);
const FLOW_REEL = '0123456789'.repeat(2).split('').join('\n');

// roundingMode "trunc" is newer Intl. Older engines fall back to standard rounding.
const TRUNC_OK = (() => {
  try { return new Intl.NumberFormat('en', { roundingMode: 'trunc' }).resolvedOptions().roundingMode === 'trunc'; }
  catch (e) { return false; }
})();
function makeFormatter(opts) {
  const o = Object.assign({}, opts);
  if (o.roundingMode && !TRUNC_OK) delete o.roundingMode;
  return new Intl.NumberFormat('en-US', o);
}

// One observer for every number: off-screen numbers skip their draw until they scroll in.
const flowIO = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const el = e.target;
    el._vis = e.isIntersecting;
    if (el._vis && el._dirty) { el._dirty = false; el.draw(false); }
  }
}, { rootMargin: '150px 0px' });

class FlowNumber extends HTMLElement {
  static get observedAttributes() { return ['value', 'trend']; }

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [FLOW_SHEET];
    this.wrap = document.createElement('span');
    this.wrap.className = 'w'; // symbols and digits share one line box, so "$" centres with the digits
    root.appendChild(this.wrap);
    this._opts = {};
    this._fmt = makeFormatter({});
    this._text = '';
    this._vis = false;
    this._dirty = false;
    this.num = 0;
    this.drawn = false;
  }

  get format() { return this._opts; }
  set format(opts) {
    this._opts = opts || {};
    this._fmt = makeFormatter(this._opts);
    this._text = '';
    if (this.drawn) this.draw(false);
  }

  connectedCallback() {
    if (!this.drawn) {
      this.num = Number(this.getAttribute('value')) || 0;
      this.drawn = true;
      this.draw(false);
    }
    flowIO.observe(this);
  }

  disconnectedCallback() { flowIO.unobserve(this); }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal || !this.drawn) return;
    if (name === 'value') {
      const prev = this.num;
      this.num = Number(newVal) || 0;
      this.say();   // the spoken value is current at once, even while the digits wait to be drawn (off-screen)
      if (this._vis) this.draw(!document.hidden, this.num - prev);   // a hidden tab draws the new value without rolling
      else this._dirty = true;
    } else if (name === 'trend') {
      if (this._vis) this.draw(false);
      else this._dirty = true;
    }
  }

  draw(animate, delta) {
    if (!this.isConnected) return;
    const text = this.say();
    if (text === this._text) return;
    this._text = text;

    const w = this.wrap;
    const chars = [...text];
    const fresh = new Set();

    // 1. Structure: rebuilt only when the number of characters changes.
    //    Digits stay aligned from the right; an existing digit keeps its reel position.
    if (w.children.length !== chars.length) {
      const oldPos = [];
      for (const s of w.children) { const r = s.firstChild; if (r && r._p !== undefined) oldPos.push(r._p); }
      let digitTotal = 0;
      for (const ch of chars) if (ch >= '0' && ch <= '9') digitTotal++;
      const frag = document.createDocumentFragment();
      let seen = 0;
      for (const ch of chars) {
        if (ch >= '0' && ch <= '9') {
          const oldIdx = oldPos.length - digitTotal + seen;
          const slot = document.createElement('span');
          slot.className = 'slot';
          const reel = document.createElement('span');
          reel.className = 'reel';
          reel.textContent = FLOW_REEL;
          reel._p = oldIdx >= 0 ? oldPos[oldIdx] : 0;
          slot.appendChild(reel);
          slot.appendChild(document.createElement('span')).className = 'sz';
          frag.appendChild(slot);
          fresh.add(reel);
          seen++;
        } else {
          const sym = document.createElement('span');
          sym.className = 'sym';
          sym.textContent = ch;
          frag.appendChild(sym);
        }
      }
      w.textContent = '';
      w.appendChild(frag);
    }

    // 2. Decide all writes first (no DOM writes in this loop).
    const trend = this.getAttribute('trend') || 'default';
    const snaps = []; // [reel, pos, ...]: same digit on another copy, or first placement
    const moves = []; // [reel, pos, ...]: animated
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const el = w.children[i];
      if (ch < '0' || ch > '9') {
        if (el.textContent !== ch) el.textContent = ch;
        continue;
      }
      const reel = el.firstChild;
      if (el.lastChild.textContent !== ch) el.lastChild.textContent = ch;
      const b = ch.charCodeAt(0) - 48;
      const pos = reel._p;
      if (!animate) { snaps.push(reel, b); continue; }
      if (fresh.has(reel)) snaps.push(reel, pos);

      const a = pos % 10;
      let dir;
      if (trend === '1' || trend === '+1') dir = 1;
      else if (trend === '-1') dir = -1;
      else if (trend === '0') dir = b > a ? 1 : b < a ? -1 : 0;
      else dir = delta > 0 ? 1 : delta < 0 ? -1 : 0;
      if (dir === 0) continue;
      const n = dir > 0 ? (b - a + 10) % 10 : (a - b + 10) % 10;
      if (n === 0) continue; // unchanged digit stays still

      // Snap only if the move would leave copies 0-19 (same digit, so invisible).
      let start = pos;
      if (dir > 0 && pos + n > 19) start = pos - 10;
      else if (dir < 0 && pos - n < 0) start = pos + 10;
      if (start !== pos) snaps.push(reel, start);
      moves.push(reel, start + dir * n);
    }

    // 3. Apply. Snaps run with transitions off, then ONE reflow, then the animated moves.
    const rolls = !this._rolls && moves.length;
    if (rolls) this._rolls = w.classList.add('roll') || 1;
    if (snaps.length || rolls) {
      w.classList.add('snap');
      for (let k = 0; k < snaps.length; k += 2) {
        snaps[k].style.transform = 'translate(-50%,' + -5 * snaps[k + 1] + '%)';
        snaps[k]._p = snaps[k + 1];
      }
      // The reflow commits the snaps with transitions off. Reels made in this draw have no earlier position to slide
      // from, so a first draw (every number as a page or cart list is built) skips it instead of forcing a layout each.
      if (moves.length || snaps.some((reel, k) => !(k & 1) && !fresh.has(reel))) void w.offsetHeight;
      w.classList.remove('snap');
    }
    for (let k = 0; k < moves.length; k += 2) {
      moves[k].style.transform = 'translate(-50%,' + -5 * moves[k + 1] + '%)';
      moves[k]._p = moves[k + 1];
    }
    // A little after the roll's time the plain digits take over; a new change restarts the clock.
    if (moves.length) { clearTimeout(this._settle); this._settle = setTimeout(() => { this._rolls = 0; w.classList.remove('roll'); }, 720); }
  }

  // What a screen reader reads: the formatted value. Kept separate from draw, which waits while the number is off-screen.
  say() {
    const text = this._fmt.format(this.num);
    if (this.getAttribute('aria-label') !== text) this.setAttribute('aria-label', text);
    return text;
  }
}
customElements.define('flow-number', FlowNumber);
