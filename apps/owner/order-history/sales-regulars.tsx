// Owns the Regular customers part of the Sales page: guests with 3 orders or more under one phone number, of any type. It
// has its own read, made only when the part is opened. To remove it: this file, its row in screens/sales.tsx and the
// Worker's readRegulars with its route.
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { callLink, whatsappLink } from "../screens/guest-card-share";
import { Answer, Line } from "./sales-charts";
import { amounts, longDate, salesCopy, type Locale } from "./sales-copy";
import { defaultFeatureTiers, FeatureLock } from "../plan-features";
import { salesFrom, type Regulars, type SalesRange } from "./sales";
import { loadRegulars } from "./sales-read";
import { planRefused } from "./server";

/** The same number as the Worker's REGULAR_ORDERS. */
const AT_LEAST = 3;

/** `range` "all" is the 45 days that full orders are kept. The range and week day count with Pro only: without it the answer is
 * over all 45 days, and says so (`locked`). */
export default function RegularsPart({ businessId, pageId, range, today, weekday, currency, locale }: {
  businessId: string; pageId: string; range: SalesRange; today: string; weekday: number | null; currency: string; locale: Locale;
}) {
  const t = salesCopy[locale];
  const from = salesFrom(range, today);
  const [answer, setAnswer] = useState<Regulars | null>(null);
  const [failed, setFailed] = useState<"" | "read" | "plan">("");
  const [open, setOpen] = useState<string | null>(null);
  const read = useCallback(() => {
    let live = true;
    setFailed(""); setAnswer(null);
    loadRegulars(businessId, pageId, from, weekday).then((next) => { if (live) setAnswer(next); }, (error) => { if (live) setFailed(planRefused(error) ? "plan" : "read"); });
    return () => { live = false; };
  }, [businessId, pageId, from, weekday]);
  useEffect(() => read(), [read]);
  const list = answer?.customers;
  if (failed === "plan") return <FeatureLock feature="regulars" tier={defaultFeatureTiers.regulars} locale={locale} />;
  return (
    <>
      {answer && answer.count > 0 && <Answer>{t.comeBack(answer.count)}</Answer>}
      <p className="mb-3 text-sm text-muted-foreground">{answer?.locked ? t.regularsNote(AT_LEAST, "all", null) : t.regularsNote(AT_LEAST, range, weekday)}</p>
      {answer?.failed && <p role="alert" className="mb-3 text-sm text-destructive">{t.daysMissing(answer.failed.map((day) => longDate(day, locale)).join(locale === "ar" ? "، " : ", "))}</p>}
      {failed ? (
        <div role="alert" className="grid justify-items-start gap-2">
          <p className="text-sm text-destructive">{t.failed}</p>
          <Button type="button" variant="outline" onClick={() => void read()}>{t.retry}</Button>
        </div>
      ) : !list ? <LoadingState /> : !list.length ? <p className="py-4 text-sm text-muted-foreground">{t.noRegulars}</p> : (
        <ul>
          {list.map((person) => (
            <Line key={person.phone} name={person.name || t.noName} under={t.count(person.orders)} value={amounts(person.money, currency, locale)}
              open={open === person.phone} onPress={() => setOpen(open === person.phone ? null : person.phone)}>
              {open === person.phone && (
                <p className="pb-3 text-sm"><span dir="ltr">{person.phone}</span>
                  {whatsappLink(person.phone) && <> · <a className="underline" href={whatsappLink(person.phone)!} target="_blank" rel="noreferrer">{t.chat}</a></>}
                  {callLink(person.phone) && <> · <a className="underline" href={callLink(person.phone)!}>{t.call}</a></>}</p>
              )}
            </Line>
          ))}
        </ul>
      )}
    </>
  );
}
