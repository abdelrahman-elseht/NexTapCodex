import { describe, expect, it } from "vitest";
import { readAnnouncement, readUntil } from "../../workers/phase1-foundation/src/bot/announcement-read";
import { saysOnly } from "../../workers/phase1-foundation/src/bot/announcement-words";
// Covers what a message about announcements means, when its last day is, and which model texts say something the owner did not. 2026-12-30 is a Wednesday.

const TODAY = "2026-12-30";

describe("reading an announcement message", () => {
  it.each([
    ["نزل إعلان: في ماتش النهارده على الشاشة", { act: "post", words: "في ماتش النهارده على الشاشة" }],
    ["حطلي اعلان على الصفحة إن عندنا \"قهوة\" جديدة، 50 جنيه!", { act: "post", words: "عندنا \"قهوة\" جديدة، 50 جنيه!" }],
    ["عايز أعمل إعلان", { act: "post", words: undefined }],
    ["عايز أعمل إعلان لحد بكرة: مفيش دليفري", { act: "post", words: "مفيش دليفري", until: "2026-12-31" }],
    ["post an announcement: Live music tonight", { act: "post", words: "Live music tonight" }],
    ["ايه الإعلانات", { act: "show" }],
    ["شيل الإعلان", { act: "remove", which: [] }],
    ["امسح اعلان الماتش", { act: "remove", which: ["الماتش"] }],
    ["الإعلان اللي فوق مش باين", {}],
    ["اللاتيه خلص", {}],
  ])("%s", (text, wish) => expect(readAnnouncement(text, TODAY)).toEqual(wish));

  it.each([["النهارده بس", TODAY], ["لحد الخميس", "2026-12-31"], ["الأربعاء", "2027-01-06"], ["5/3", "2027-03-05"], ["لمدة 3 أيام", "2027-01-01"], ["أسبوع", "2027-01-05"],
    ["لحد ما أشيله", "remove"], ["من غير نهاية", "remove"], ["لحد الماتش ما يخلص", null], ["29/12/2026", null]])("ends %s", (text, day) => expect(readUntil(text, TODAY)).toBe(day));

  it.each([
    ["خصم ٢٠٪ يوم الجمعة من 9", "20% off this Friday from 9", true],
    ["خصم ٢٠٪ يوم الجمعة من 9", "20% discount this Friday from 9 to 11", false],
    ["الساعة تسعة بالليل", "At 9 tonight", true],
    ["ماتش على الشاشة", "Match on the screen tomorrow", false],
    ["ماتش على الشاشة", "Match on the screen, free coffee", false],
    ["ماتش على الشاشة", "Match on the screen on Friday", false],
    ["قهوة بـ 1,000 جنيه", "Coffee for 1000 EGP", true],
    ["قهوة بـ 50 جنيه", "Coffee for EGP", false],
  ])("%s / %s", (said, written, ok) => expect(saysOnly(written, said)).toBe(ok));
});
