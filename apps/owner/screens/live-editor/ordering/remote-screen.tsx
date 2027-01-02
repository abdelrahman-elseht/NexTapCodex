// Owns "Who confirms delivery and pickup?": the cashier app or WhatsApp, how many days ahead guests can book, and how long a delivery
// takes, which with the order's own preparation time says when staff are reminded to start (domain/order-later.ts). A press saves at
// once; a typed number when its box is left, on Done and on leaving. Excludes loading and writing (use-order-modes.ts).
import { useEffect, useRef, useState } from "react";
import { plainBox } from "@/apps/owner/number-text";
import { arMinutes } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import { LATER_DAYS, TRIP_MAX, TRIP_MIN, type OrderRemote } from "@/workers/phase1-foundation/src/domain/order-later";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { Segmented } from "../editors/controls";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import { ChoiceCard, TextBox } from "../question-screen/answers";
import { QuestionScreen, type SaveState } from "../question-screen/question-screen";

const EXAMPLE_PREP = 20;

/** The line under the order type cards. */
export const remoteValue = (locale: Locale, remote: OrderRemote, live: boolean) => live && remote.via === "app" ? pick(locale, "The cashier app", "تطبيق الكاشير") : pick(locale, "WhatsApp", "واتساب");

export function RemoteScreen({ locale, remote, live, delivery, save, trouble, onSave, onBack }: {
  locale: Locale; remote: OrderRemote; /** The plan has the cashier app. */ live: boolean; /** Delivery is on. */ delivery: boolean; save: SaveState; trouble?: React.ReactNode;
  onSave: (next: OrderRemote) => Promise<boolean>; onBack: () => void;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [trip, setTrip] = useState(String(remote.trip));
  const number = /^\d{1,3}$/.test(trip.trim()) ? Number(trip) : null;
  const bad = number === null || number < TRIP_MIN || number > TRIP_MAX;
  const via = live ? remote.via : "whatsapp";

  const typed = useRef<OrderRemote | null>(null);
  typed.current = !bad && number !== remote.trip ? { ...remote, trip: number } : null;
  const write = useRef(onSave);
  write.current = onSave;
  const saveTyped = () => typed.current ? write.current(typed.current) : Promise.resolve(true);
  useEffect(() => () => { void saveTyped(); }, []);
  useSaveOnPageLeave(() => typed.current && write.current(typed.current));
  // a number typed and not saved yet goes with the press
  const change = (patch: Partial<OrderRemote>) => void write.current({ ...(typed.current ?? remote), ...patch });

  const lead = EXAMPLE_PREP + (number ?? remote.trip);
  return (
    <QuestionScreen locale={locale} testId="page-ordering-remote" corner={<TourButton sub="page-ordering-remote" />} onBack={onBack} title={delivery ? t("Who confirms delivery and pickup?", "من يؤكد التوصيل والاستلام؟") : t("Who confirms pickup?", "من يؤكد الاستلام؟")}
      save={save} trouble={trouble} onDone={async () => { if (bad) return false; const ok = await saveTyped(); if (ok) onBack(); return ok; }}>
      <div className="grid gap-6">
        <div role="radiogroup" aria-label={t("Who confirms", "من يؤكد")} className="grid gap-2">
          <ChoiceCard role="radio" help="tour.remote.app" on={via === "app"} disabled={!live} label={t("The cashier app", "تطبيق الكاشير")} onPress={() => change({ via: "app" })}
            note={live ? t("Guests see it being prepared and the time left. Stamps and sales are counted for you. If the order can't reach the cashier's phone, WhatsApp opens.",
              "يرى العميل التحضير والوقت المتبقي. تُحسب الأختام والمبيعات لك. وإذا لم يصل الطلب إلى هاتف الكاشير، يُفتح واتساب.")
              : t("Not in your plan.", "غير متاح في باقتك.")} />
          <ChoiceCard role="radio" help="tour.remote.whatsapp" on={via === "whatsapp"} label={t("WhatsApp", "واتساب")} onPress={() => change({ via: "whatsapp" })}
            note={t("You get the order as a message only. Guests don't see its progress, and no stamps or sales are counted for you.", "يصلك الطلب كرسالة فقط. لا يرى العميل تقدّم طلبه، ولا تُحسب الأختام أو المبيعات لك.")} />
        </div>
        <div data-help="tour.remote.days" className="grid gap-2">
          <h2 className="text-base font-semibold">{t("How far ahead can people order?", "قبل كم يوم يمكن للعملاء أن يطلبوا؟")}</h2>
          <Segmented label={t("How far ahead", "قبل كم يوم")} value={String(remote.days)} onChange={(next) => change({ days: Number(next) })}
            options={LATER_DAYS.map((days) => ({ value: String(days), label: days === 0 ? t("Off", "متوقف") : days === 1 ? t("Today", "اليوم") : t(`${days} days`, `${days} أيام`) }))} />
          <p className="text-sm text-muted-foreground">{remote.days ? t("People can still choose \"As soon as possible\".", "يمكن للعملاء دائمًا اختيار «في أقرب وقت».") : t("People can only order for as soon as possible.", "يمكن للعملاء الطلب في أقرب وقت فقط.")}</p>
        </div>
        {delivery && via === "app" && remote.days > 0 && (
          <div className="grid gap-2">
            <TextBox id="remote-trip" help="tour.remote.trip" inputMode="numeric" dir="ltr" value={trip} label={t("How many minutes does a delivery take?", "كم دقيقة يستغرق التوصيل؟")}
              error={bad ? t(`Enter a number from ${TRIP_MIN} to ${TRIP_MAX}.`, `أدخل رقمًا من ${TRIP_MIN} إلى ${TRIP_MAX}.`) : undefined}
              onChange={(event) => setTrip(plainBox(event.target))} onBlur={() => void saveTyped()} />
            <p className="text-sm text-muted-foreground">{t(`For an order booked for later, we remind the cashier to start early enough. Example: ${EXAMPLE_PREP} min to make it, so ${lead} min before.`,
              `للطلبات المحجوزة لوقت لاحق، نذكّر الكاشير بأن يبدأ مبكرًا بما يكفي. مثال: التحضير ${arMinutes(EXAMPLE_PREP)}، فيكون التذكير قبل الموعد بـ ${arMinutes(lead)}.`)}</p>
          </div>
        )}
      </div>
    </QuestionScreen>
  );
}
