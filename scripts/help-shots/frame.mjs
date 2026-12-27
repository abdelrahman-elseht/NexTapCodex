// Owns how a picture looks (docs/designs/help-and-lessons/topic.jpg): a crop around the real control, a ring on it, an
// arrow to it and everything else quieter. Text the crop would cut through is left out, so no picture shows half a word.
/* global window, document, getComputedStyle, Image, NodeFilter -- compose() and its helpers run in the browser. */
import { settle } from "./browser.mjs";

// As wide as the phone, so nothing is ever cut at the sides.
export const STEP_SIZE = { width: 390, height: 238 };
export const SCREEN_SIZE = { width: 390, height: 230 };
const QUALITY = 0.8;

/** Runs in the page: chooses the crop and draws over it. Returns the crop, or why there is none. */
function compose({ element, area: given, size, ring }) {
  const view = { width: window.innerWidth, height: window.innerHeight };
  const box = (node) => { const r = node.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  // A popover, so it lies over the app's own windows: nothing else can be drawn above a modal one.
  const layer = document.createElement("div");
  layer.id = "nx-shot";
  layer.popover = "manual";
  layer.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;border:0;padding:0;background:none;z-index:2147483647;pointer-events:none;overflow:hidden";

  // Every line of text (and every field, for what is typed in it) that can be seen.
  const lines = [];
  const seen = (node, r) => {
    const x = Math.min(Math.max((r.l + r.r) / 2, 0), view.width - 1);
    const y = (r.t + r.b) / 2;
    if (y < 0 || y >= view.height) return true;
    const top = document.elementFromPoint(x, y);
    return !top || node.contains(top) || top.contains(node);
  };
  // Words inside the Pages preview count when the crop is chosen, but are never painted over: it is a picture itself.
  const inside = [];
  for (const frame of document.querySelectorAll("iframe")) {
    if (!frame.checkVisibility({ visibilityProperty: true }) || !frame.contentDocument) continue;
    const at = frame.getBoundingClientRect();
    const words = frame.contentDocument.createTreeWalker(frame.contentDocument.body, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      const range = frame.contentDocument.createRange();
      range.selectNodeContents(words.currentNode);
      if (!words.currentNode.textContent.trim()) continue;
      for (const r of range.getClientRects()) {
        if (r.width >= 1 && r.height >= 1 && r.bottom > 0 && r.top < at.height) inside.push({ l: at.left + r.left, t: at.top + r.top, r: at.left + r.right, b: at.top + r.bottom });
      }
    }
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    const parent = text.parentElement;
    if (!text.textContent.trim() || !parent?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || parent.getBoundingClientRect().width <= 1) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    for (const r of range.getClientRects()) {
      const line = { l: r.left, t: r.top, r: r.right, b: r.bottom, node: parent };
      if (r.width >= 1 && r.height >= 1 && seen(parent, line)) lines.push(line);
    }
  }
  for (const field of document.querySelectorAll("input:not([type=checkbox]):not([type=radio]), textarea, select")) {
    if (!field.checkVisibility() || !(field.value || field.placeholder)) continue;
    const line = { ...box(field), node: field };
    if (seen(field, line)) lines.push(line);
  }
  const crossing = (list, y) => list.filter((line) => (line.t < y - 0.5 && line.b > y + 0.5));
  const cut = (y) => crossing(lines, y);
  // The bar stuck to the top: a picture of something under it starts below it or takes all of it.
  const bar = [...document.querySelectorAll("header")].find((node) => getComputedStyle(node).position === "sticky");
  const under = bar && element && !bar.contains(element) ? bar.getBoundingClientRect().bottom : 0;
  const overlap = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));

  const left = Math.round((view.width - size.width) / 2);
  const offsets = [0];
  for (let step = 1; step <= 90; step += 1) offsets.push(-step, step);
  let target = null;
  let ideal;
  if (ring) {
    let r;
    if (given) r = { l: given.x, t: given.y, r: given.x + given.width, b: given.y + given.height };
    else {
      // A field is ringed with its label.
      r = box(element.matches("input, select, textarea") ? element.closest("label") ?? element : element);
    }
    // A long list or a whole card is ringed from its top, down to a gap between lines, leaving room for the arrow.
    if (r.b - r.t > size.height - 68) {
      let b = r.t + size.height - 68;
      const through = () => lines.filter((line) => line.t < b + 5 && line.b > b - 2 && line.r > r.l && line.l < r.r);
      for (let found = through(); found.length && b > r.t + 90; found = through()) b = Math.min(...found.map((line) => line.t)) - 6;
      r = { ...r, b };
    }
    // Kept inside the screen: a tab of the bottom bar sits a few pixels from its edge.
    target = { l: Math.max(r.l - 5, left + 3), t: r.t - 5, r: Math.min(r.r + 5, left + size.width - 3), b: Math.min(r.b + 5, view.height - 3) };
    ideal = Math.round((target.t + target.b - size.height) / 2);
  } else {
    ideal = Math.round(box(element).t - 12);
  }
  ideal = Math.min(Math.max(ideal, 0), view.height - size.height);

  const rtl = document.documentElement.dir === "rtl";
  // The arrow comes from the free side: beside the control first, else under or over it.
  const arrows = (crop) => {
    if (!target) return [null];
    const cx = (target.l + target.r) / 2;
    const cy = (target.t + target.b) / 2;
    const right = { from: [target.r + 46, cy], to: [target.r + 7, cy] };
    const lefty = { from: [target.l - 46, cy], to: [target.l - 7, cy] };
    const under = { from: [cx, target.b + 46], to: [cx, target.b + 7] };
    const over = { from: [cx, target.t - 46], to: [cx, target.t - 7] };
    return [rtl ? lefty : right, under, over, rtl ? right : lefty]
      .filter(({ from }) => from[0] >= crop.l + 5 && from[0] <= crop.r - 5 && from[1] >= crop.t + 5 && from[1] <= crop.b - 5);
  };

  let best = null;
  for (const offset of offsets) {
    const top = ideal + offset;
    if (top < 0 || top + size.height > view.height) continue;
    const crop = { l: left, t: top, r: left + size.width, b: top + size.height };
    if (target && (target.t < crop.t + 3 || target.b > crop.b - 3)) continue;
    // A screen picture always keeps where it starts: its title or marked control.
    if (!target && crop.t > 0 && crop.t > box(element).t - 4) continue;
    for (const [order, arrow] of arrows(crop).entries()) {
      let covered = 0;
      if (arrow) {
        const area = { l: Math.min(arrow.from[0], arrow.to[0]) - 8, t: Math.min(arrow.from[1], arrow.to[1]) - 3, r: Math.max(arrow.from[0], arrow.to[0]) + 8, b: Math.max(arrow.from[1], arrow.to[1]) + 3 };
        covered = lines.reduce((sum, line) => sum + overlap(area, line), 0);
      }
      const halfBar = crop.t > 0 && crop.t < under ? under - crop.t : 0;
      // Covering words is worse than any other side or place.
      const score = halfBar * 1000 + (crossing(inside, crop.t).length + crossing(inside, crop.b).length) * 100 + (cut(crop.t).length + cut(crop.b).length) * 400 + (covered ? 2000 + covered * 2 : 0) + order * 30 + Math.abs(offset) * (target ? 1 : 40);
      if (!best || score < best.score) best = { score, crop, arrow };
    }
  }
  if (!best) return { error: "the control does not fit in the picture with its arrow" };
  const { crop, arrow } = best;

  const add = (css) => { const node = document.createElement("div"); node.style.cssText = `position:fixed;${css}`; layer.append(node); return node; };
  const at = (r) => `left:${r.l}px;top:${r.t}px;width:${r.r - r.l}px;height:${r.b - r.t}px;box-sizing:border-box;`;
  const paper = (node) => {
    for (let now = node; now; now = now.parentElement) {
      const color = getComputedStyle(now).backgroundColor;
      if (color !== "transparent" && !color.endsWith(", 0)") && !color.endsWith("/ 0)")) return color;
    }
    return "#fff";
  };
  for (const line of new Set([...cut(crop.t), ...cut(crop.b)])) add(`${at({ l: line.l - 1, t: line.t - 1, r: line.r + 1, b: line.b + 1 })}background:${paper(line.node)}`);
  if (target) {
    const radius = Math.max((element && parseFloat(getComputedStyle(element).borderTopLeftRadius)) || 0, 8) + 4;
    add(`${at(target)}border-radius:${radius}px;box-shadow:0 0 0 200vmax rgba(255,255,255,.56)`);
    add(`${at(target)}border-radius:${radius}px;border:3px solid #111`);
    const [x1, y1] = arrow.from;
    const [x2, y2] = arrow.to;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const wing = (turn) => `${x2 - 10 * Math.cos(angle + turn)},${y2 - 10 * Math.sin(angle + turn)}`;
    // A white edge keeps the arrow clear of whatever it has to pass over.
    const path = `M${x1},${y1}L${x2},${y2}M${wing(0.7)}L${x2},${y2}L${wing(-0.7)}`;
    layer.insertAdjacentHTML("beforeend", `<svg style="position:fixed;left:0;top:0" width="${view.width}" height="${view.height}" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${path}" stroke="#fff" stroke-width="9"/><path d="${path}" stroke="#111" stroke-width="3"/></svg>`);
  }
  document.body.append(layer);
  layer.showPopover();
  return { clip: { x: crop.l, y: crop.t, width: size.width, height: size.height } };
}

/** A WebP of `png` at the picture's size; a smaller or taller part is centred on white, whole. */
async function encode(painter, png, size) {
  const url = await painter.evaluate(async ({ source, width, height, quality }) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const paint = canvas.getContext("2d");
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, width, height);
    paint.imageSmoothingQuality = "high";
    const scale = Math.min(width / image.width, height / image.height);
    const [w, h] = [image.width * scale, image.height * scale];
    paint.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
    return canvas.toDataURL("image/webp", quality);
  }, { source: `data:image/png;base64,${png.toString("base64")}`, width: size.width * 2, height: size.height * 2, quality: QUALITY });
  if (!url.startsWith("data:image/webp")) throw new Error("help-shots: this browser cannot write WebP");
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

/** Scrolls the control to where the picture wants it: in the middle when ringed, else just below the top bar. */
function place(node, centred) {
  // A window scrolls its own list, which scrolling the page would not move.
  if (node.closest("dialog, [role='dialog']")) return node.scrollIntoView({ block: node.getBoundingClientRect().height > 170 ? "start" : "center", behavior: "instant" });
  const bar = [...document.querySelectorAll("header")].find((one) => getComputedStyle(one).position === "sticky");
  const under = 12 + (bar && !bar.contains(node) ? bar.getBoundingClientRect().bottom : 0);
  const box = node.getBoundingClientRect();
  if (centred && box.height <= 170) return node.scrollIntoView({ block: "center", behavior: "instant" });
  window.scrollTo({ top: window.scrollY + box.top - (centred ? under + 8 : under), behavior: "instant" });
}

/** The picture of `element`: ringed with an arrow (`ring`), the screen from it downwards, or all of it (`whole`). A part of
 *  the Pages preview is given as `area`, its box on screen, already scrolled into sight. */
export async function takePicture(page, painter, element, { where, ring = false, whole = false, area }) {
  const size = ring ? STEP_SIZE : SCREEN_SIZE;
  if (element) {
    // Again until it stays put: content above can change height after the scroll, and the app can scroll by itself.
    const top = () => element.evaluate((node) => node.getBoundingClientRect().top);
    let at;
    for (let tries = 0; tries < 6; tries += 1) {
      await element.evaluate(place, ring || whole);
      const placed = await top();
      await settle(page);
      at = await top();
      if (tries && at === placed) break;
    }
  }
  let clip;
  if (whole) {
    const box = await element.boundingBox();
    clip = { x: box.x - 8, y: box.y - 8, width: box.width + 16, height: box.height + 16 };
  } else {
    const handle = element ? await element.elementHandle() : null;
    const result = await page.evaluate(compose, { element: handle, area, size, ring });
    if (result.error) throw new Error(`help-shots: ${where}: ${result.error}`);
    clip = result.clip;
  }
  const png = await page.screenshot({ clip, animations: "disabled", caret: "hide" });
  await page.evaluate(() => document.getElementById("nx-shot")?.remove());
  return { bytes: await encode(painter, png, size), width: size.width * 2, height: size.height * 2 };
}

/** Whether two pictures look the same. The browser does not draw a scaled photo to the very same pixels every time, so a
 *  faint difference is not a change; a changed word or control differs strongly on many pixels. */
export async function looksSame(painter, one, other) {
  return painter.evaluate(async (sources) => {
    const [a, b] = await Promise.all(sources.map(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const paint = canvas.getContext("2d");
      paint.drawImage(image, 0, 0);
      return { size: `${image.width}x${image.height}`, data: paint.getImageData(0, 0, image.width, image.height).data };
    }));
    if (a.size !== b.size) return false;
    let strong = 0;
    for (let at = 0; at < a.data.length; at += 4) {
      if (Math.max(Math.abs(a.data[at] - b.data[at]), Math.abs(a.data[at + 1] - b.data[at + 1]), Math.abs(a.data[at + 2] - b.data[at + 2])) > 48) strong += 1;
    }
    return strong < 8;
  }, [one, other].map((bytes) => `data:image/webp;base64,${bytes.toString("base64")}`));
}
