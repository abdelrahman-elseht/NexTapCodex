// Owns the guest's bill of an order of 100, shown over a money question with the asked line lit. The amounts are the
// cart's own arithmetic (calculateOrderCharges). Excludes the question, the paper it is
// drawn on (../picture/receipt.tsx) and the charges' storage.
import { calculateOrderCharges, type OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { siteCopy } from "@/workers/phase1-foundation/src/profile-ui/site/site-copy";
import { pick, type Locale } from "../copy";
import { Receipt, type ReceiptLine } from "../picture/receipt";
import type { Mode } from "./charges";
import { money } from "./words";

export const BILL_SUBTOTAL_MINOR = 10_000;

export function Bill({ locale, unit, mode, charges, lit, booking }: {
  locale: Locale; unit: string; mode: Mode; charges: OrderCharges; lit: "delivery" | "tax" | "service"; booking: boolean;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const own = charges[mode] ?? {};
  const total = calculateOrderCharges([{ amountMinor: BILL_SUBTOTAL_MINOR }], own);
  // the cart's own words for its lines
  const word = siteCopy(locale);
  const taxLine = own.taxPercent !== undefined ? `${word("Taxes")} (${own.taxPercent}%)` : word("Taxes");
  const heading = mode === "delivery" ? t("A delivery order", "طلب توصيل") : mode === "onsite" ? t("An order at a table", "طلب على الطاولة")
    : booking ? t("A booking", "طلب حجز") : t("A pick up order", "طلب استلام");
  const lines: ReceiptLine[] = [
    ...(mode === "onsite" && (total.serviceMinor || lit === "service") ? [{ id: "service", label: word("Service fees"), value: money(total.serviceMinor, unit) }] : []),
    ...(total.taxMinor || lit === "tax" ? [{ id: "tax", label: taxLine, value: money(total.taxMinor, unit) }] : []),
    ...(mode === "delivery" ? [{ id: "delivery", label: word("Delivery Fees"), value: total.deliveryFeeMinor ? money(total.deliveryFeeMinor, unit) : t("Free", "مجانًا") }] : []),
  ];
  return (
    <Receipt help="tour.price.bill" title={heading} testId="ordering-bill" items={[{ id: "items", label: t("Food and drinks", "الأكل والمشروبات"), value: money(total.subtotalMinor, unit) }]}
      lines={lines.map((line) => ({ ...line, lit: line.id === lit }))} total={{ label: word("Total"), value: money(total.totalMinor, unit) }} />
  );
}
