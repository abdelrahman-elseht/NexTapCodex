// Ownership: static scan of the customer page scripts (public/profile-assets/site/*.js) for ${} values written into HTML
// template literals. Classifies each value as escaped (SiteEscape.html, or a helper whose output escapes its values),
// static (fixed copy, a number, or a repository-fixed token) or unescaped. Owns the scan and the static-value list only.
// Excludes the rule's allow-list (scripts/check-customer-view.mjs) and runtime behaviour (tests/unit/site-escape.test.ts).
export const HELPER_OUTPUT = new Set([
  // helpers whose own templates escape their page values (cart.js)
  "flowMoney(amt)", "flowMoney(0)", "field('address', 'location')", "field('building', 'building')",
  "field('instructions', 'note')", "items",
  "field('name', 'user')",
  // box(icon, inner, extra): the cart's inset field; cart.js builds inner and extra from templates that escape their values
  "inner", "extra",
  // errorLine(key): the required-field message under a cart field; its id and text are escaped in its own template
  "errorLine(key)", "errorLine('pickupAt')", "errorLine('name')",
  // group-cart.js: members() escapes the friends' names in its own template; paint(html) is only given templates that escape theirs
  "members()", "html",
  // receipt.js, and the plain slip in cart.js: rows(), inkMark(), word() and button() escape what they are given in their own templates
  "rows(o.guest, 'cf-guest')", "rows(o.sums, 'cf-sums')", "inkMark(o, o.state)", "word(o.cancel)", "word(o.open)", "word(o.done)", "word(o.code)",
  "button(o.code, ' data-cf-code')", "button(o.wa ? o.cancel : o.done)",
  // receipt.js: bill() is the paper itself and escapes every value it is given in its own template
  "bill(o)",
  // order-ready.js: got() escapes its number and its words
  "got(0, W.undo)", "got(1, o.off ? W.ok : W.got, bright)",
  // sent-order.js: photo(), icon() and reach() escape the address, the icon's name and the words in their own templates, and the
  // photo's fallback address is built from an encoded id and escaped whole
  "photo(i)", "rows.slice(3, 6).map(photo).join('')", "icon(name, wide && words)", "encodeURIComponent(a)",
  "reach(wa, 'whatsapp', w.wa, !code, 1)", "reach(tel, 'call', w.call, !code && !wa)",
  // empty-cart.js: names() escapes each item's count and name
  "names(add)", "names(out)",
  // catalog.js: the card's sticker and the closed line escape their words in their own templates; quick-add.js: the end of a row in
  // the list of names (a price or "Sold out", escaped by its caller)
  "sticker", "later", "end",
  // cart-time.js: chip() escapes its words and its value; its class is fixed copy
  "slots.map(s => chip('at', s, clock(t.minute(s)), s === at ? ' on' : '')).join('')", "t.nearest(at).map(s => chip('at', s, t.words(s))).join('')",
  // order-card.js: pieces its own helpers (below) made
  "main", "head", "low", "art", "follow", "links", "drawn", "who", "parts.join('')", "(o.body?.items || []).slice(0, 3).map(photo).join('')",
  "[!has('notify=\"ring\"') && ring(four), ...reach(o, four).filter(a => a && !(has(w.ask) && a.includes('>' + w.wa + '<') || has(w.callC) && a.includes('>' + w.call + '<'))), !tell && code, s.canDrop && button('cancel', w.cancel, icon(X), four)].filter(Boolean).join('')",
]);

// Helpers whose templates escape every value they are given, whatever it is: a call of one, whole, is escaped output.
// order-card.js: icon, use, button, link (its attributes are fixed copy), attr, row, pile, items, steps, waysHTML (copies of the page's own
// tiles, written out by the browser); cart.js: field, errorLine, said, row, rolled (an amount as a rolling number); catalog.js: priceHTML, wave (a drawing); quick-add.js: money, flow
const HELPER_CALL = /^(?:icon|use|button|link|attr|row|pile|items|steps|waysHTML|got|field|errorLine|said|priceHTML|wave|money|flow|rolled|Cart\.rolled)\(/;

export const STATIC_VALUES = new Set([
  "i", "i === mode", "it.qty", "qty", "c.size", "s.icon", "r2(v)",
  "rows.tax.percent", "orderNo", "(option.priceMinorDelta / 100).toFixed(2)",
  // field names and icon names passed as literals by cart.js field(key, icon)
  "icon", "key",
  // sent-order.js reach(): a fixed attribute pair
  "' target=\"_blank\" rel=\"noopener\"'",
  // receipt.js: drawings written in the file, and the attribute the slip's own code gives its button()
  "LETTER", "TEETH", "more",
  // cart.js: a drawing and the words of its own list; cart-time.js: whether a time is chosen; fixed class names and data names
  "BIN", "T.change", "id", "cls", "what", "on", "!on", "iso(at).slice(11)",
  "SiteCopy.t(ROWS[0]?.id ? 'Add another friend' : 'Share cart with friends')",
  // group-after.js: the stamp's drawing and the two fixed lines under it, written in the file
  "seal", "line",
  // catalog.js: the wave's two drawings; quick-add.js: its drawings, a count and a number
  "WAVES[i % 2]", "MINUS", "PLUS", "CROSS", "PEOPLE", "CART", "count", "d", "n.toFixed(2)", "'<button class=\"product-add\" type=\"button\"></button>'",
]);

const ESCAPE_CALL = /^(?:esc|SiteEscape\.html)\(/;
const FIXED_COPY = /^SiteCopy\.t\('[^'{}]*'\)$/;

function lineOf(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

// index after the closing quote of the string starting at i
function skipQuoted(source, i) {
  const quote = source[i];
  let j = i + 1;
  while (j < source.length && source[j] !== quote) j += source[j] === "\\" ? 2 : 1;
  return j + 1;
}

// a "/" starts a regex literal after an operator or keyword, not after a value
function regexAllowed(source, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(source[j])) j--;
  return j < 0 || /[(,=:[!&|?{};+\-*%<>~^]/.test(source[j]) || /(?:return|typeof)$/.test(source.slice(Math.max(0, j - 6), j + 1));
}

function skipRegex(source, i) {
  let j = i + 1;
  let inClass = false;
  while (j < source.length && source[j] !== "\n") {
    const c = source[j];
    if (c === "\\") { j += 2; continue; }
    if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    else if (c === "/" && !inClass) { j++; break; }
    j++;
  }
  while (j < source.length && /[a-z]/i.test(source[j])) j++;
  return j;
}

// Walks code from i. Inside a ${} (untilBrace) it returns the index of the closing brace; nested templates are recorded with their owner.
function scanCode(source, i, untilBrace, owner, templates) {
  let depth = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === '"' || c === "'") { i = skipQuoted(source, i); continue; }
    if (c === "/" && source[i + 1] === "/") { const end = source.indexOf("\n", i); i = end < 0 ? source.length : end; continue; }
    if (c === "/" && source[i + 1] === "*") { const end = source.indexOf("*/", i + 2); i = end < 0 ? source.length : end + 2; continue; }
    if (c === "/" && regexAllowed(source, i)) { i = skipRegex(source, i); continue; }
    if (c === "`") { i = scanTemplate(source, i + 1, owner, templates); continue; }
    if (c === "{") depth++;
    else if (c === "}") {
      if (untilBrace && depth === 0) return i;
      depth--;
    }
    i++;
  }
  return i;
}

// Reads a template literal after its opening backtick; records its ${} expressions. Returns the index after the closing backtick.
function scanTemplate(source, i, owner, templates) {
  const record = { owner, ownHtml: false, exprs: [] };
  templates.push(record);
  let staticText = "";
  while (i < source.length) {
    const c = source[i];
    if (c === "\\") { i += 2; continue; }
    if (c === "`") { i++; break; }
    if (c === "$" && source[i + 1] === "{") {
      const start = i + 2;
      const end = scanCode(source, start, true, record, templates);
      record.exprs.push({ start, end, text: source.slice(start, end).trim() });
      i = end + 1;
      continue;
    }
    staticText += c;
    i++;
  }
  record.ownHtml = /<[a-zA-Z/!]/.test(staticText);
  return i;
}

const isHtmlTemplate = (record) => record.ownHtml || (record.owner ? isHtmlTemplate(record.owner) : false);

// Splits an expression at its top-level ?, :, ||, && and ?? and returns the parts whose value is written out.
// A condition (the part before ? or &&) is not written, so it is skipped.
export function outputParts(expr) {
  const parts = [];
  const seps = [];
  let depth = 0;
  let start = 0;
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (c === '"' || c === "'") { i = skipQuoted(expr, i); continue; }
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (depth === 0) {
      const two = expr.slice(i, i + 2);
      if (two === "||" || two === "&&" || two === "??") {
        parts.push(expr.slice(start, i)); seps.push(two); i += 2; start = i; continue;
      }
      if (c === "?" && expr[i + 1] !== ".") { parts.push(expr.slice(start, i)); seps.push("?"); start = i + 1; }
      else if (c === ":") { parts.push(expr.slice(start, i)); seps.push(":"); start = i + 1; }
    }
    i++;
  }
  parts.push(expr.slice(start));
  return parts.map((part, k) => ({ text: part.trim(), written: seps[k] !== "?" && seps[k] !== "&&" }))
    .filter((part) => part.written)
    .map((part) => part.text);
}

function closesAtEnd(text) {
  const open = text.indexOf("(");
  let depth = 0;
  let i = open;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") { i = skipQuoted(text, i); continue; }
    if (c === "(") depth++;
    else if (c === ")") { depth--; if (depth === 0) return i === text.length - 1; }
    i++;
  }
  return false;
}

// "escaped", "static" or "unescaped" for one written part
export function classifyPart(part) {
  if (part === "") return "static";
  if (/^(['"])[^'"]*\1$/.test(part) || /^\d+$/.test(part)) return "static";
  if (ESCAPE_CALL.test(part) && closesAtEnd(part)) return "escaped";
  if (HELPER_OUTPUT.has(part) || (HELPER_CALL.test(part) && closesAtEnd(part))) return "escaped";
  if (STATIC_VALUES.has(part) || FIXED_COPY.test(part)) return "static";
  return "unescaped";
}

export function classifyExpression(expr) {
  const statuses = outputParts(expr).map(classifyPart);
  if (statuses.includes("unescaped")) return "unescaped";
  return statuses.includes("escaped") ? "escaped" : "static";
}

// Every ${} value inside an HTML template literal (nested templates count as HTML when their owner is HTML).
// An expression that itself contains a template is skipped here: its inner template is scanned on its own.
export function scanHtmlValues(source) {
  const templates = [];
  scanCode(source, 0, false, null, templates);
  const values = [];
  for (const record of templates) {
    if (!isHtmlTemplate(record)) continue;
    for (const expr of record.exprs) {
      if (expr.text.includes("`")) continue;
      values.push({ line: lineOf(source, expr.start), expr: expr.text, status: classifyExpression(expr.text) });
    }
  }
  return values.sort((a, b) => a.line - b.line);
}
