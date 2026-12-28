// Covers how minutes read in Arabic (domain/arabic-minutes.ts) and the places that write them: a stored "Ready in" fact, the guest
// page's older saved times, its order-again wait and its pager, the owner's settings, and the cashier's stamp note.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ringCopy } from "@/apps/owner/counter-ring/copy";
import { waitText } from "@/apps/owner/screens/counter/stamp-help";
import { longDayLine } from "@/apps/owner/screens/setup/screens/hours-pick";
import { arMinutes, arMinuteWord } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import { prepFact, prepMinutesOf, prepWordsOf, withReadableMinutes } from "@/workers/phase1-foundation/src/domain/prep-time";
import { siteCopy } from "@/workers/phase1-foundation/src/profile-ui/site/site-copy";

const counts = [1, 2, 3, 5, 10, 11, 15, 45, 120];
const label = { en: "Ready in", ar: "جاهز خلال" };

describe("minutes in Arabic", () => {
  it("reads one and two as words, 3 to 10 as دقائق and 11 and up as دقيقة", () => {
    expect(counts.map(arMinutes)).toEqual(["دقيقة", "دقيقتين", "3 دقائق", "5 دقائق", "10 دقائق", "11 دقيقة", "15 دقيقة", "45 دقيقة", "120 دقيقة"]);
    // beside a box that already shows the number; an empty box or a wrong one keeps the plain word
    expect([1, 2, 3, 10, 11, 0, Number.NaN].map(arMinuteWord)).toEqual(["دقيقة", "دقيقتين", "دقائق", "دقائق", "دقيقة", "دقيقة", "دقيقة"]);
  });

  it("is what the owner's settings, the hours question and the cashier's note show", () => {
    expect([2, 5, 15].map(ringCopy.ar.phoneGapUnit)).toEqual(["دقيقتين", "دقائق", "دقيقة"]);
    expect([2, 5, 15].map(ringCopy.ar.lateUnit)).toEqual(["دقيقتين", "دقائق", "دقيقة"]);
    expect([1, 2, 10, 45].map((n) => waitText(n, true))).toEqual(["دقيقة", "دقيقتين", "10 دقائق", "45 دقيقة"]);
    expect(longDayLine({ open: true, start: "08:00", end: "06:05" } as Parameters<typeof longDayLine>[0], "ar")).toContain("و5 دقائق،");
  });

  it("says how long until the same phone can order again", () => {
    const line = "You just sent an order. You can send another in {n} min.";
    expect(siteCopy("ar")(line, { n: 2, nAr: arMinutes(2) })).toBe("لقد أرسلت طلبًا للتو. يمكنك إرسال طلب آخر بعد دقيقتين.");
    expect(siteCopy("en")(line, { n: 2, nAr: arMinutes(2) })).toBe("You just sent an order. You can send another in 2 min.");
  });

  it("is the pager's own rule too, and order-ready.js's", () => {
    const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
    const rule = /\{ min: (n => [^,]+),/.exec(readFileSync(new URL("pager-show.js", site), "utf8"))?.[1];
    expect(counts.map(new Function(`return ${rule}`)() as (n: number) => string)).toEqual(counts.map(arMinuteWord));
    const about = /about: (n => `جاهز خلال .+? تقريبًا`)/.exec(readFileSync(new URL("order-ready.js", site), "utf8"))?.[1];
    expect(counts.map(new Function(`return ${about}`)() as (n: number) => string)).toEqual(counts.map((n) => `جاهز خلال ${arMinutes(n)} تقريبًا`));
  });
});

describe("the stored Ready in time", () => {
  it("is written by the rule and read back as the same number, with no words left over", () => {
    expect([1, 2, 5, 15].map((n) => prepFact(n).value.ar)).toEqual(["دقيقة", "دقيقتين", "5 دقائق", "15 دقيقة"]);
    for (const n of counts) {
      expect(prepMinutesOf({ facts: [prepFact(n)] })).toBe(n);
      expect(prepWordsOf({ facts: [prepFact(n)] }, "ar")).toBeNull();
      expect(prepMinutesOf({ facts: [{ label, value: { ar: arMinutes(n) } }] })).toBe(n);
    }
  });

  it("shows guests a time saved before the rule by the rule, and leaves the owner's own words", () => {
    const shown = (ar: string) => withReadableMinutes({ facts: [{ label, value: { en: "x", ar } }] }).facts[0]!.value;
    expect(shown("10 دقيقة")).toEqual({ en: "x", ar: "10 دقائق" });
    expect(["2 دقيقة", "15 دقيقة", "10 - 15 دقيقة", "حوالي 5 دقيقة"].map((ar) => shown(ar).ar)).toEqual(["دقيقتين", "15 دقيقة", "10 - 15 دقيقة", "حوالي 5 دقيقة"]);
    const other = { facts: [{ label: { en: "Rest", ar: "الراحة" }, value: { ar: "5 دقيقة" } }] };
    expect(withReadableMinutes(other)).toBe(other);
  });
});
