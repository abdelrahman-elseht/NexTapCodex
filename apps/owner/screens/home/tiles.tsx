// Owns Home's tiles, three across: one for each job this person may open on this page, with one short fact where there is
// one. Which screens those are is destinations.ts; the facts come from the Home read (../overview.tsx).
import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { offered, screenIcons, screenName, type Access, type ScreenId } from "../../destinations";
import { pathFor } from "../../ui";
import { plannedFact, signupsFact, soldOutFact, type HomeSummary, type Locale } from "./texts";

const TILES: readonly ScreenId[] = ["catalog", "pages", "share", "loyalty", "pager-devices", "schedules", "wifi", "leads", "help"];
/** A tile whose screen the plan may not include, by the feature that opens it. */
const PLAN: Partial<Record<ScreenId, NonNullable<HomeSummary["locked"]>[number]>> = { catalog: "catalog", loyalty: "loyalty", "pager-devices": "cashierRing" };

export function tileName(screen: ScreenId, locale: Locale): string {
  if (screen === "share") return locale === "en" ? "QR code" : "رمز QR";
  if (screen === "wifi") return "Wi-Fi";
  return screenName(screen, locale);
}

function fact(screen: ScreenId, summary: HomeSummary, locale: Locale): string | null {
  if (screen === "catalog" && summary.soldOut) return soldOutFact(summary.soldOut, locale);
  if (screen === "schedules" && summary.planned) return plannedFact(summary.planned, locale);
  if (screen === "leads" && summary.signups) return signupsFact(summary.signups, locale);
  return null;
}

export function HomeTiles({ businessId, pageId, locale, runsPager, access, summary }: {
  businessId: string; pageId: string; locale: Locale; runsPager: boolean; access: Access; summary: HomeSummary | null;
}) {
  return (
    <ul className="grid grid-cols-3 gap-2" data-help="tour.home.jobs" aria-label={locale === "en" ? "What do you want to do?" : "ماذا تريد أن تفعل؟"}>
      {TILES.filter((screen) => offered(screen, runsPager, access)).map((screen) => {
        const Icon = screenIcons[screen];
        const locked = Boolean(PLAN[screen] && summary?.locked.includes(PLAN[screen]));
        const note = locked ? (locale === "en" ? "Higher plan" : "خطة أعلى") : summary ? fact(screen, summary, locale) : null;
        return (
          <li key={screen} className="grid">
            <Link to={pathFor(businessId, pageId, screen)} data-tile={screen}
              className="grid min-h-20 min-w-0 content-center justify-items-center gap-1 rounded-xl bg-muted px-1 py-2 text-center transition-colors hover:bg-muted/70 active:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {locked ? <Lock aria-hidden="true" className="size-5 text-muted-foreground" /> : <Icon aria-hidden="true" className="size-5" />}
              <span className="text-sm leading-tight font-medium break-words">{tileName(screen, locale)}</span>
              {note && <span className="text-xs leading-tight text-muted-foreground">{note}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
