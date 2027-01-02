// Owns "Time zone": type a city, press it, and it saves with Undo. The time there now is beside each city, so the owner can
// check it against their own clock. Excludes the list and the search (zones.ts).
import { useState } from "react";
import { Check } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import { pickTimezone } from "../editors/hours-days";
import { timezoneOf } from "../editors/hours-model";
import { Footer, LookFrame, type LookProps } from "./frame";
import { cityName, findZones, timeIn } from "./zones";

export function ZoneScreen(props: LookProps & { onSee: () => void }) {
  const { ctx, model, saved } = props;
  const locale = ctx.locale;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [query, setQuery] = useState("");
  const current = timezoneOf(model);
  const zones = findZones(query, current);
  return (
    <LookFrame locale={locale} title={t("Time zone", "المنطقة الزمنية")} testId="page-zone" tour={<TourButton sub="page-zone" />} onBack={props.onBack}
      footer={<Footer props={props} label={t("See my page", "عرض صفحتي")} onPress={props.onSee} help="tour.look.see" />}>
      <p className="text-sm text-muted-foreground">{t("Your opening hours and offers follow this clock.", "ساعات العمل والعروض تتبع هذا التوقيت.")}</p>
      <div data-help="editor.fields" className="grid gap-2">
        <Input type="search" data-help="tour.zone.search" dir="auto" aria-label={t("Type a city", "اكتب اسم مدينة")} placeholder={t("Type a city", "اكتب اسم مدينة")} value={query}
          className="h-14 text-lg" onChange={(event) => setQuery(event.target.value)} />
        {zones.length === 0 && <p role="status" className="py-2 text-center text-sm text-muted-foreground">{t("No city with this name. Try the biggest city near you.", "لا توجد مدينة بهذا الاسم. جرّب أكبر مدينة قريبة منك.")}</p>}
        <ul className="grid grid-cols-1 gap-1">
          {zones.map((zone) => {
            const on = zone === current;
            return (
              <li key={zone} className="grid">
                <button type="button" data-help="tour.zone.city" aria-pressed={on} data-zone={zone} onClick={() => { setQuery(""); void saved.save("timezone", (page) => pickTimezone(page, zone)); }}
                  className={cn("flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50", on ? "bg-primary text-primary-foreground" : "active:bg-muted")}>
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate font-semibold">{cityName(zone, locale)}</span>
                    <bdi dir="ltr" className={cn("justify-self-start truncate text-xs rtl:justify-self-end", on ? "text-primary-foreground/80" : "text-muted-foreground")}>{zone.replace(/_/g, " ")}</bdi>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums">{timeIn(zone, locale)}</span>
                  {on && <Check aria-hidden="true" className="size-4 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </LookFrame>
  );
}
