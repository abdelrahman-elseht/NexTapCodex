// Owns "How do people get their order?" (docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): the order type cards and the
// closed lines under them, and which of its questions is open (delivery price, tax, table service, who confirms delivery and pickup, order times). A card
// saves by itself. Excludes the money questions (price-screen.tsx), the times question (times-screen.tsx), who confirms delivery and pickup (remote-screen.tsx), the checkout
// offers (../checkout-offers/) and publishing.
import { useCallback, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { checkoutOffersValue } from "../checkout-offers/offer-model";
import { PLAN_TYPE } from "../editors/order-times-model";
import { currencyLabel, pageCurrency } from "../editors/currency";
import type { EditorContext } from "../editors/photo-picker";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import type { ProfileModel } from "../profile-model";
import { ChoiceCard, ValueLine } from "../question-screen/answers";
import { QuestionScreen } from "../question-screen/question-screen";
import { useProfileSave, type ProfileSaving } from "../question-screen/use-profile-save";
import { MODES, serviceOf, taxNumbers, type Mode } from "./charges";
import { ORDER_REMOTE_DEFAULT } from "@/workers/phase1-foundation/src/domain/order-later";
import { OrderIcon } from "./icons";
import { PriceScreen } from "./price-screen";
import { RemoteScreen, remoteValue } from "./remote-screen";
import { TimesScreen, timesValue } from "./times-screen";
import { useOrderModes, type DraftWrites } from "./use-order-modes";
import { modeList, modeWord, money } from "./words";

export type OrderingAsk = "main" | "delivery" | "tax" | "service" | "times" | "remote";

export type OrderingScreenProps = {
  ctx: EditorContext;
  ask: OrderingAsk;
  model: ProfileModel;
  saving: Omit<ProfileSaving, "onSaved">;
  trouble?: React.ReactNode;
  writes: DraftWrites;
  /** Opens one of the questions under the cards. */
  onAsk: (ask: Exclude<OrderingAsk, "main">) => void;
  onBack: () => void;
  /** The checkout offers, on their own screen. */
  onOffers: () => void;
  onOpenHours: () => void;
  /** Something here was saved on this visit: "order-modes" or "order-charges". */
  onSaved: (section: string) => void;
};

export function OrderingScreen({ ctx, ask, model, saving, trouble, writes, onAsk, onBack, onOffers, onOpenHours, onSaved }: OrderingScreenProps) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const modesSaved = useCallback(() => onSaved("order-modes"), [onSaved]);
  const modes = useOrderModes(ctx, writes, modesSaved);
  const profile = useProfileSave({ ...saving, onSaved: () => onSaved("order-charges") });
  const [lastOn, setLastOn] = useState(false);
  useEffect(() => { setLastOn(false); }, [ask]);

  const data = modes.data;
  if (!data) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-4" data-testid="page-ordering">
        {modes.loadError ? (
          <>
            <p role="alert" className="text-center text-sm text-destructive">{modes.loadError}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void modes.reload()}>{t("Try again", "حاول مرة أخرى")}</Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onBack}>{t("Back", "رجوع")}</Button>
          </>
        ) : <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />{t("Loading", "جارٍ التحميل")}</p>}
      </div>
    );
  }

  const offered = MODES.filter((mode) => (data.presetOrderModes as Mode[]).includes(mode));
  const on = offered.filter((mode) => modes.orderModes.includes(mode));
  const charges = (model.orderCharges as OrderCharges | undefined) ?? {};
  const unit = currencyLabel(pageCurrency(model), locale);
  const hours = { openingHours: model.openingHours ?? [], ...(model.openingWeek ? { openingWeek: model.openingWeek } : {}), ...(model.openingExceptions ? { openingExceptions: model.openingExceptions } : {}) };

  if (ask === "times") {
    return <TimesScreen locale={locale} data={{ ...data, hours }} on={on} times={modes.orderTimes} stops={modes.stops} save={modes.state}
      onSave={(orderTimes) => modes.change({ orderTimes })} onBack={onBack} onOpenHours={onOpenHours} />;
  }
  const remote = modes.orderRemote ?? ORDER_REMOTE_DEFAULT, away = on.some((mode) => mode !== "onsite");
  if (ask === "remote" && away) {
    return <RemoteScreen locale={locale} remote={remote} live={data.liveOrders} delivery={on.includes("delivery")} save={modes.state} trouble={trouble}
      onSave={(orderRemote) => modes.change({ orderRemote })} onBack={onBack} />;
  }
  // A link or Back can ask about a type that is off by now: the cards then stand in for it.
  const asked = ask === "delivery" ? on.includes("delivery") && ask : ask === "service" ? on.includes("onsite") && ask : ask === "tax" && ask;
  if (asked) {
    return <PriceScreen key={asked} ctx={ctx} what={asked} on={on} booking={data.booking} model={model} save={profile.save} settle={profile.settle} state={profile.state} trouble={trouble} onBack={onBack} />;
  }

  function turn(mode: Mode) {
    const next = on.includes(mode) ? on.filter((entry) => entry !== mode) : [...on, mode];
    if (!next.length) { setLastOn(true); return; }
    setLastOn(false);
    // Stored in the business type's own order, as the server keeps it.
    void modes.change({ orderModes: (data!.presetOrderModes as Mode[]).filter((entry) => next.includes(entry)) });
  }

  const service = serviceOf(charges);
  const taxes = taxNumbers(charges, on);
  const notOffered = MODES.filter((mode) => !offered.includes(mode)).map((mode) => modeWord(locale, mode, data.booking));
  return (
    <QuestionScreen locale={locale} testId="page-ordering" corner={<TourButton sub="page-ordering" />} onBack={onBack} title={t("How do people get their order?", "كيف يحصل العملاء على طلباتهم؟")}
      sub={on.length ? t(`Now: ${modeList(locale, on, data.booking)}.`, `الآن: ${modeList(locale, on, data.booking)}.`) : undefined}
      save={modes.state.status !== "idle" ? modes.state : profile.state} trouble={trouble} onDone={async () => { onBack(); return true; }}
      foot={offered.length ? (
        <>
          {on.includes("delivery") && <ValueLine help="ordering.delivery" label={t("Delivery price", "سعر التوصيل")} value={charges.delivery?.deliveryFeeMinor ? money(charges.delivery.deliveryFeeMinor, unit) : t("Free", "مجانًا")} onPress={() => onAsk("delivery")} />}
          {on.length > 0 && <ValueLine help="ordering.tax" label={t("Tax", "الضريبة")} value={taxes.length ? taxes.map((number) => `${number}%`).join(" / ") : t("None", "لا توجد")} onPress={() => onAsk("tax")} />}
          {on.includes("onsite") && <ValueLine help="ordering.service" label={t("Table service", "خدمة الطاولة")} value={!service ? t("None", "لا توجد") : service.form === "percent" ? `${service.value}%` : money(service.value, unit)} onPress={() => onAsk("service")} />}
          {away && <ValueLine help="tour.ordering.remote" label={t("Delivery and pickup orders", "طلبات التوصيل والاستلام")} value={remoteValue(locale, remote, data.liveOrders)} onPress={() => onAsk("remote")} />}
          {on.length > 0 && <ValueLine help="ordering.times" label={t("Order times", "مواعيد الطلب")} value={timesValue(locale, on, modes.orderTimes)} onPress={() => onAsk("times")} />}
          <ValueLine help="ordering.offers" label={t("Offers at checkout", "العروض عند الطلب")} value={checkoutOffersValue(model, locale)} onPress={onOffers} />
        </>
      ) : undefined}>
      {!data.hours.openingWeek && !data.hours.openingHours?.length && !model.openingWeek?.intervals?.length && !model.openingExceptions?.length && (
        <div role="status" className="grid gap-2 rounded-xl border border-amber-500 p-3 text-sm">
          <p>{t("No opening hours yet, so orders are accepted at any time until you add them.", "لا توجد ساعات عمل بعد، لذلك تُقبل الطلبات في أي وقت إلى أن تضيفها.")}</p>
          <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={onOpenHours}>{t("Add opening hours", "أضف ساعات العمل")}</Button>
        </div>
      )}
      {!offered.length && <p className="text-sm text-muted-foreground">{t("This business type offers no order types.", "هذا النوع من النشاط لا يقدّم طرقًا للطلب.")}</p>}
      <div className="grid gap-2" data-help="order.types">
        {offered.map((mode) => (
          <ChoiceCard key={mode} on={on.includes(mode)} label={modeWord(locale, mode, data.booking)} icon={<OrderIcon mode={mode} />}
            note={modes.stops[PLAN_TYPE[mode]] ? t("Stopped now", "متوقف الآن") : undefined} onPress={() => turn(mode)} />
        ))}
      </div>
      {lastOn && <p role="alert" className="text-sm text-destructive">{t("Keep at least one on.", "اترك طريقة واحدة على الأقل.")}</p>}
      {offered.length > 0 && notOffered.length > 0 && (
        <p className="text-xs text-muted-foreground">{t(`Not offered for this business type: ${notOffered.join(", ")}.`, `غير متاح لهذا النوع من النشاط: ${notOffered.join("، ")}.`)}</p>
      )}
    </QuestionScreen>
  );
}
