// Owns the guest's bill of an order of 100, shown over a money question with the asked line lit. The amounts are the
// cart's own arithmetic (calculateOrderCharges). Excludes the question and the charges' storage.
import { calculateOrderCharges, type OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { cn } from "@/apps/shared/utils";
import { pick, type Locale } from "../copy";
import type { Mode } from "./charges";
import { money } from "./words";

export const BILL_SUBTOTAL_MINOR = 10_000;

export function Bill({ locale, unit, mode, charges, lit, booking }: {
  locale: Locale; unit: string; mode: Mode; charges: OrderCharges; lit: "delivery" | "tax" | "service"; booking: boolean;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const own = charges[mode] ?? {};
  const total = calculateOrderCharges([{ amountMinor: BILL_SUBTOTAL_MINOR }], own);
  const service = charges.onsite;
  const taxLine = "taxPercent" in own && own.taxPercent !== undefined ? t(`Tax ${own.taxPercent}%`, `الضريبة ${own.taxPercent}%`) : t("Tax", "الضريبة");
  const serviceLine = mode === "onsite" && service?.servicePercent !== undefined ? t(`Service ${service.servicePercent}%`, `الخدمة ${service.servicePercent}%`) : t("Service", "الخدمة");
  const heading = mode === "delivery" ? t("A delivery order", "طلب توصيل") : mode === "onsite" ? t("An order at a table", "طلب على الطاولة")
    : booking ? t("A booking", "طلب حجز") : t("A pick up order", "طلب استلام");
  const lines: Array<{ id: string; label: string; value: string }> = [
    { id: "items", label: t("Food and drinks", "الأكل والمشروبات"), value: money(total.subtotalMinor, unit) },
    ...(mode === "onsite" && (total.serviceMinor || lit === "service") ? [{ id: "service", label: serviceLine, value: money(total.serviceMinor, unit) }] : []),
    ...(total.taxMinor || lit === "tax" ? [{ id: "tax", label: taxLine, value: money(total.taxMinor, unit) }] : []),
    ...(mode === "delivery" ? [{ id: "delivery", label: t("Delivery price", "سعر التوصيل"), value: total.deliveryFeeMinor ? money(total.deliveryFeeMinor, unit) : t("Free", "مجانًا") }] : []),
  ];
  return (
    <div className="grid gap-0.5 rounded-2xl border p-3 text-sm shadow-sm" aria-live="polite" data-testid="ordering-bill">
      <p className="border-b border-dashed pb-1 text-xs font-semibold text-muted-foreground">{heading}</p>
      {lines.map((line) => (
        <p key={line.id} data-line={line.id} data-lit={line.id === lit || undefined}
          className={cn("flex justify-between gap-3 rounded-lg px-2 py-1", line.id === lit && "bg-amber-100 font-bold text-neutral-900")}>
          <span>{line.label}</span><span className="tabular-nums"><bdi>{line.value}</bdi></span>
        </p>
      ))}
      <p data-line="total" className="flex justify-between gap-3 border-t border-dashed px-2 pt-2 text-base font-bold">
        <span>{t("Total", "الإجمالي")}</span><span className="tabular-nums"><bdi>{money(total.totalMinor, unit)}</bdi></span>
      </p>
    </div>
  );
}
