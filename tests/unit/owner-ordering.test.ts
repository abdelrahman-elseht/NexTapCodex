// Guards the owner's ordering screens: a change touches only the value the owner changed, so an existing page's totals
// stay as they are; typed numbers read with the shared rule; and the order type icons stay the guest page's own.
// Excludes the screens (tests/ui/owner/ordering-screens.test.tsx) and the totals (order-charges tests).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { removeTax, serviceOf, setDeliveryFee, setService, setTax, taxNumbers, toggleTax, typedAmount, typedPercent, type Mode } from "@/apps/owner/screens/live-editor/ordering/charges";
import { ICON_SYMBOLS } from "@/apps/owner/screens/live-editor/ordering/icons";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";

const all: Mode[] = ["delivery", "onsite", "pickup"];
/** Set up by staff: a different tax per order type, no tax on pickup. */
const staffSet: OrderCharges = { delivery: { taxPercent: 5, deliveryFeeMinor: 2000 }, onsite: { taxPercent: 14, serviceFeeMinor: 1000 } };

describe("ordering charges", () => {
  it("changes only the value that was changed", () => {
    expect(setDeliveryFee(staffSet, 2500)).toEqual({ delivery: { taxPercent: 5, deliveryFeeMinor: 2500 }, onsite: staffSet.onsite });
    expect(setDeliveryFee(staffSet, undefined)).toEqual({ delivery: { taxPercent: 5 }, onsite: staffSet.onsite });
    expect(setService(staffSet, "percent", 12)).toEqual({ delivery: staffSet.delivery, onsite: { taxPercent: 14, servicePercent: 12 } });
    expect(setService(staffSet, "flat", undefined)).toEqual({ delivery: staffSet.delivery, onsite: { taxPercent: 14 } });
  });

  it("gives a new tax number to the order types already taxed, and to all of them when none is", () => {
    expect(taxNumbers(staffSet, all)).toEqual([5, 14]);
    expect(setTax(staffSet, 10, all)).toEqual({ delivery: { taxPercent: 10, deliveryFeeMinor: 2000 }, onsite: { taxPercent: 10, serviceFeeMinor: 1000 } });
    expect(setTax({}, 14, ["onsite", "pickup"])).toEqual({ onsite: { taxPercent: 14 }, pickup: { taxPercent: 14 } });
    expect(toggleTax(setTax({}, 14, all), "delivery", all)).toEqual({ onsite: { taxPercent: 14 }, pickup: { taxPercent: 14 } });
    expect(toggleTax({ onsite: { taxPercent: 14 } }, "pickup", all)).toEqual({ onsite: { taxPercent: 14 }, pickup: { taxPercent: 14 } });
  });

  it("removes tax everywhere and keeps the fees", () => {
    expect(removeTax(staffSet)).toEqual({ delivery: { deliveryFeeMinor: 2000 }, onsite: { serviceFeeMinor: 1000 } });
  });

  it("reads the service as stored", () => {
    expect(serviceOf(staffSet)).toEqual({ form: "flat", value: 1000 });
    expect(serviceOf({ onsite: { servicePercent: 12 } })).toEqual({ form: "percent", value: 12 });
    expect(serviceOf({ onsite: { taxPercent: 14 } })).toBeNull();
  });

  it.each([["", undefined], ["0", undefined], ["٠", undefined], ["14", 14], ["١٢٫٥", 12.5], ["12,5", 12.5], ["140", null], ["14%", null]])("reads the percent %j", (text, value) => {
    expect(typedPercent(text)).toBe(value);
  });

  it.each([["15", 1500], ["12،50", 1250], ["1,250", 125000], ["١٬٢٥٠", 125000], ["-5", null], ["free", null]])("reads the amount %j", (text, value) => {
    expect(typedAmount(text)).toBe(value);
  });
});

describe("the order type icons", () => {
  const page = readFileSync(new URL("../../workers/phase1-foundation/src/profile-ui/site/site-body-overlays.ts", import.meta.url), "utf8");

  it.each(Object.values(ICON_SYMBOLS))("$id is the guest page's own symbol", ({ id, viewBox, body }) => {
    const symbol = new RegExp(`<symbol id="${id}" viewBox="([^"]+)" fill="none">([\\s\\S]*?)</symbol>`).exec(page);
    expect([symbol?.[1], symbol?.[2]?.trim()]).toEqual([viewBox, body]);
  });
});
