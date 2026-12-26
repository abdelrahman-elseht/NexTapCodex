// Covers the photo counts the media step shows (apps/owner/screens/onboarding/copy.ts): the singular in English, and Arabic's four forms
// (1, 2, 3 to 10, 11 or more).
import { describe, expect, it } from "vitest";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";

const lines = (locale: "ar" | "en", n: number) => {
  const m = copyFor(locale).media;
  return [m.count(n), m.placed(n), m.needPick(n), m.unusable(n), m.failed(n)];
};

describe("photo counts on the media step", () => {
  it("says one photo in the singular in English", () => {
    expect(lines("en", 1)).toEqual(["1 photo", "1 photo placed", "1 photo needs an item", "1 photo not usable", "1 photo needs sending again"]);
    for (const n of [0, 2, 11]) expect(lines("en", n)).toEqual([`${n} photos`, `${n} photos placed`, `${n} photos need an item`, `${n} photos not usable`, `${n} photos need sending again`]);
  });

  it("uses Arabic's forms for one, two, 3 to 10, and 11 or more", () => {
    expect(lines("ar", 1)).toEqual(["صورة واحدة", "صورة واحدة أُضيفت", "صورة واحدة تحتاج إلى تحديد صنفها", "صورة واحدة غير مفيدة", "صورة واحدة تحتاج إلى إرسالها مرة أخرى"]);
    expect(lines("ar", 2)).toEqual(["صورتين", "صورتان أُضيفتا", "صورتان تحتاجان إلى تحديد صنفهما", "صورتان غير مفيدتين", "صورتان تحتاجان إلى إرسالهما مرة أخرى"]);
    for (const n of [3, 10]) expect(lines("ar", n)).toEqual([`${n} صور`, `${n} صور أُضيفت`, `${n} صور تحتاج إلى تحديد صنفها`, `${n} صور غير مفيدة`, `${n} صور تحتاج إلى إرسالها مرة أخرى`]);
    for (const n of [11, 25]) expect(lines("ar", n)).toEqual([`${n} صورة`, `${n} صورة أُضيفت`, `${n} صورة تحتاج إلى تحديد صنفها`, `${n} صورة غير مفيدة`, `${n} صورة تحتاج إلى إرسالها مرة أخرى`]);
    const saving = copyFor("ar").media.check.savingMany;
    expect([saving(2), saving(3), saving(11)]).toEqual(["نحفظ صورتين…", "نحفظ 3 صور…", "نحفظ 11 صورة…"]);
  });
});
