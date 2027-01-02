// Owns cutting the news strip out of the drawn page for "Today's news" and the setup's own news box: the whole slanted
// strip, lying between the two colours it crosses on the page, and a dashed place on it while nothing is written. Excludes
// the frame that shows it (../picture/page-picture.tsx).
import { PAGE_PARTS } from "../picture/page-parts";
import type { PictureCut } from "../picture/picture-html";

/** What the strip's slant adds above it: half of 410px times sin 1.6 degrees. */
const SLANT = 6;

/** `emptyWords`: what the dashed place says; left out when there is news to show. */
export const newsCut = (emptyWords?: string): PictureCut => ({
  target: PAGE_PARTS.news,
  head: false,
  adjust: (doc) => {
    const strip = doc.querySelector<HTMLElement>(PAGE_PARTS.news);
    if (!strip) return;
    // on the page it is pulled up over the photo, which a picture of the strip alone does not have
    strip.style.margin = "0 -10px";
    strip.parentElement?.setAttribute("style", `padding:${SLANT}px 0;background:linear-gradient(var(--primary) 50%,var(--secondary) 0)`);
    const tape = doc.querySelector<HTMLElement>(PAGE_PARTS.newsTape);
    if (emptyWords === undefined) {
      // the page's script repeats the words to fill the strip (shell.js): without that their start slides out of sight
      const words = tape?.querySelector<HTMLElement>("ul");
      if (!words) return;
      words.style.minWidth = "410px";
      const again = words.cloneNode(true) as HTMLElement;
      again.setAttribute("aria-hidden", "true");
      words.parentElement!.appendChild(again);
      return;
    }
    if (!tape) return;
    const place = doc.createElement("p");
    place.setAttribute("style", "border:2px dashed currentColor;border-radius:12px;margin:8px 22px;padding:10px;text-align:center;font:400 15px/1.4 system-ui,sans-serif");
    place.textContent = emptyWords;
    tape.replaceChildren(place);
    tape.style.height = "auto";
    strip.style.height = "auto";
  },
});
