// Owns what the picture of the guest's Wi-Fi window shows: the page's own window, opened in the drawn page and filled
// with what the owner typed, either the side with the code or the form guests fill first. The guest page's scripts do not
// run in the picture, so this writes what windows.js would. Excludes drawing the page (../picture) and the window itself
// (site-body-overlays.ts, windows.js).
import { siteCopy } from "@/workers/phase1-foundation/src/profile-ui/site/site-copy";
import type { PictureCut } from "../picture/picture-html";

export type WifiWindow =
  | { side: "code"; ssid: string; password: string | null; qrSvg: string | null }
  | { side: "form"; language: string; fields: ReadonlyArray<{ label: string; type: string }> };

/** The margin of the stored code, in modules, which windows.js cuts off. */
const QUIET = 4;

const CSS = `
  #wifi-sheet{position:static!important;display:block!important;height:auto!important;max-height:none!important;overflow:visible!important;padding:12px 0!important;margin:0!important;background:#fff;max-width:none;width:100%}
  #wifi-sheet .md-overlay{display:none}
  #wifi-sheet .wifi-sheet{width:358px!important;height:auto!important;max-height:none!important;overflow:visible!important;margin:0 auto!important;opacity:1!important;transform:none!important}
  #wifi-sheet .wifi-card{position:static!important;transform:none!important}
  #wifi-sheet .wifi-face{position:static!important;transform:none!important;visibility:visible!important;transition:none!important}
  #wifi-sheet .wifi-form{overflow:visible!important}
  #wifi-sheet .nx-empty{min-height:18px;min-width:150px;border:2px dashed currentColor;border-radius:8px;opacity:.6}
  html,body{background:#fff!important;min-height:0!important}
`;

function fill(doc: Document, shown: WifiWindow) {
  const dialog = doc.querySelector("#wifi-sheet");
  if (!dialog) return;
  dialog.setAttribute("open", "");
  // Inside the window, so it travels with it when the picture is redrawn.
  const style = doc.createElement("style");
  style.textContent = CSS + (shown.side === "code" ? "#wifi-sheet .wifi-front{display:none!important}" : "#wifi-sheet .wifi-back{display:none!important}");
  dialog.appendChild(style);
  if (shown.side === "code") {
    for (const [selector, value] of [["#wifi-ssid", shown.ssid], ["#wifi-pass", shown.password ?? ""]] as const) {
      const line = dialog.querySelector(selector);
      if (!line) continue;
      line.textContent = value;
      line.classList.toggle("nx-empty", !value && !(selector === "#wifi-pass" && shown.password === null));
    }
    // A network without a password shows no password line, as on the page.
    if (shown.password === null) {
      const row = dialog.querySelector("#wifi-pass")?.closest(".wifi-row");
      row?.setAttribute("style", "display:none");
    }
    const box = dialog.querySelector<HTMLElement>("#wifi-qr");
    if (!box) return;
    if (!shown.qrSvg) {
      box.setAttribute("style", "border:2px dashed currentColor;border-radius:12px;background:none;width:200px;height:200px;opacity:.6");
      box.innerHTML = "";
      return;
    }
    box.innerHTML = `<div class="wifi-qr-fit">${shown.qrSvg
      .replace(/viewBox="0 0 (\d+(?:\.\d+)?) \1"/, (_, side: string) => `viewBox="${QUIET} ${QUIET} ${Number(side) - QUIET * 2} ${Number(side) - QUIET * 2}"`)
      .replace(/<rect width="(\d+(?:\.\d+)?)" height="\1" fill="#fff"\/>/, "")}</div>`;
    const svg = box.querySelector("svg");
    svg?.setAttribute("width", "176");
    svg?.setAttribute("height", "176");
    // A page on its own colours draws the code in them (data-qr), not in NexTap's gold.
    const colours = box.getAttribute("data-qr")?.split(",") ?? [];
    if (colours.length > 1) {
      for (const gradient of box.querySelectorAll("linearGradient")) {
        gradient.replaceChildren(...colours.map((colour, index) => {
          const stop = doc.createElementNS("http://www.w3.org/2000/svg", "stop");
          stop.setAttribute("offset", String(index / (colours.length - 1)));
          stop.setAttribute("stop-color", colour);
          return stop;
        }));
      }
    }
    return;
  }
  const words = siteCopy(shown.language);
  const list = dialog.querySelector("#wifi-fields");
  if (!list) return;
  list.replaceChildren(...shown.fields.map((field) => {
    const label = doc.createElement("label");
    label.className = "pay-field";
    const name = doc.createElement("span");
    name.className = "group-label";
    name.textContent = field.label ? words(field.label) : "…";
    const input = doc.createElement("input");
    input.className = "pay-input";
    if (field.type === "phone") input.setAttribute("placeholder", "01XXXXXXXXX");
    label.appendChild(name);
    label.appendChild(input);
    return label;
  }));
}

export const wifiCut = (shown: WifiWindow): PictureCut => ({ target: "#wifi-sheet", head: false, adjust: (doc) => fill(doc, shown) });
