// Reads the menu times of the page a preview frame has loaded (its embedded site data), so the hour slider uses the draft's own times
// and asks the server nothing. Null on a page without them: no times, or a plan without menu times. Part of the live editor's own
// chunk; the slider itself is loaded only when this finds some.
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";

export type PreviewMenu = { times: MenuTime[]; /** The café's clock, as the page reads it. */ zone: string };

export function previewMenu(doc: Document | null | undefined): PreviewMenu | null {
  try {
    const data = JSON.parse(doc?.getElementById("nextap-site-data")?.textContent ?? "") as { menuTimeZone?: string; catalog?: { menuTimes?: MenuTime[] } };
    const times = data.catalog?.menuTimes;
    if (!times?.length) return null;
    let zone = data.menuTimeZone || "Africa/Cairo";
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); } catch { zone = "Africa/Cairo"; }
    return { times, zone };
  } catch { return null; }
}
