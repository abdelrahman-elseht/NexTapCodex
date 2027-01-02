// The offer of a screen's page tour, in its own lazy chunk: a small card, never a blocking one, shown once per screen on
// this phone and at most once each time the app is opened. It waits while anything else has the floor (a lesson or a
// tour, a window, an order that rings, a failure or a save under way, typing) and gives way if one appears.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { startTour } from "../launcher";
import type { Locale } from "../types";
import { tours } from "../topics/tours";
import { readWorld, topDialog } from "./dom";
import { partsOf } from "./engine";
import { markTourOffered, offeredTours, tourTaken } from "./storage";
import { arCount, enCount } from "@/apps/shared/plural";
import "./offer.css";

export interface OfferProps { businessId: string; pageId: string; screen: string; locale: Locale }

/** The one offer of this app opening: none yet, or the screen it was made on. */
let madeOn: string | null = null;

const TAKEN = [
  ".nx-help", '[data-testid="counter-tap-gate"]', '[data-testid="counter-sheet"]', '[data-testid="counter-pill"]', '[aria-labelledby="pager-order-title"]',
  '[data-help-state="saving"]', '[data-help-state="publishing"]', '[data-help-state="failed"]',
  // A failure the screen reports. The app's quiet notes use the same role (Alert), so those do not count.
  '[role="alert"]:not([data-slot="alert"])', '[role="status"].text-destructive', 'main [data-slot="skeleton"]',
  // The Products screen's bottom buttons (Save, Publish, "+ Add to this item"): the card would sit on them.
  '[data-testid="catalog-bar"] button',
  // The same for Your page's bar: Publish, or why a change is not saved.
  '[data-testid="page-bar"]',
].join(",");

/** How many parts the tour has here now, or 0 while the screen is not free for the offer. */
export function offerParts(root: Document, screen: string, width: number): number {
  const tour = tours.find((one) => one.id === `tour-${screen}`);
  if (!tour || tourTaken(screen) || root.querySelector(TAKEN) || topDialog(root, width) || root.location.hash.startsWith("#order=")) return 0;
  if (root.activeElement?.matches("input,textarea,select")) return 0;
  const world = readWorld(root, screen, null, width);
  return world.preview === "loading" || world.sub ? 0 : partsOf(tour, world).length;
}

const words = {
  en: { say: (n: number) => `New here? See this page in ${enCount(n, "step")}`, show: "Show me", no: "No thanks" },
  ar: { say: (n: number) => `أول مرة هنا؟ تعرّف على هذه الصفحة في ${arCount(n, ["خطوة واحدة", "خطوتين", "خطوات", "خطوة"])}`, show: "أرني", no: "لا، شكرًا" },
};

export default function TourOffer({ screen, locale }: OfferProps) {
  const [shown, setShown] = useState<{ screen: string; parts: number } | null>(null);
  const [answered, setAnswered] = useState(false);
  useEffect(() => {
    if (answered || (madeOn !== null ? madeOn !== screen : offeredTours()?.includes(screen) !== false)) return;
    let seen = 0;
    let typed = false;
    const onType = () => { typed = true; setShown(null); };
    document.addEventListener("input", onType, true);
    // Looked at once a second: the screen has to hold still for two looks before the offer is made.
    const timer = window.setInterval(() => {
      const parts = typed || document.visibilityState === "hidden" ? 0 : offerParts(document, screen, window.innerWidth);
      const steady = parts > 1 && parts === seen;
      seen = parts;
      if (parts < 2) setShown(null);
      else if (steady && (madeOn === screen || markTourOffered(screen))) { madeOn = screen; setShown({ screen, parts }); }
    }, 1000);
    return () => { window.clearInterval(timer); document.removeEventListener("input", onType, true); setShown(null); };
  }, [screen, answered]);

  if (answered || shown?.screen !== screen) return null;
  const say = words[locale].say(shown.parts);
  return <section className="nx-offer" aria-label={say} aria-live="polite">
    <p>{say}</p>
    <Button type="button" size="touch" onClick={() => { setAnswered(true); startTour(screen); }}>{words[locale].show}</Button>
    <Button type="button" size="touch" variant="ghost" onClick={() => setAnswered(true)}>{words[locale].no}</Button>
  </section>;
}
