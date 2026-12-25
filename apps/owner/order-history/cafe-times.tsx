// Owns the line that names whose clock a screen's times are on. Excludes how a time is written (../../shared/clock.ts).
import { zoneWords } from "@/apps/shared/clock";
import { shownZone } from "./safety";

export function CafeTimes({ locale }: { locale: "en" | "ar" }) {
  const zone = shownZone();
  return zone ? <p className="text-xs text-muted-foreground">{locale === "ar" ? `الأوقات ${zoneWords(zone, locale)}.` : `Times are ${zoneWords(zone, locale)}.`}</p> : null;
}
