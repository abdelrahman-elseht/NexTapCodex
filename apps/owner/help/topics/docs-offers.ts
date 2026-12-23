// The offer jobs as documents. Each shows its lesson's own steps.
import type { HelpDoc, HelpScreen, Topic } from "../types";
import { changeOffer, endOffer, makeOffer, planOffer } from "./offers";
import { stepsFrom } from "./steps-from";

const job = (lesson: Topic, screen: HelpScreen, en: string, ar: string): HelpDoc => ({
  id: lesson.id, screen, need: { feature: "offers" }, lesson: lesson.id, title: lesson.title, words: { en, ar }, steps: stepsFrom(lesson),
});

export const offerDocs: HelpDoc[] = [
  job(makeOffer, "pages", "offer deal discount combo bundle promo sale new create make",
    "عرض عروض اعمل خصم كومبو تخفيض اوكازيون جديد"),
  job(changeOffer, "pages", "change edit update offer deal combo bundle",
    "تعديل اعدل اغير العرض العروض الخصم الكومبو"),
  job(planOffer, "schedules", "plan schedule later future date time automatic offer discount holiday",
    "جدولة اجدول بعدين ميعاد تاريخ وقت لوحده عرض خصم العيد رمضان"),
  job(endOffer, "pages", "end stop cancel remove delete offer deal finish",
    "انهي انهاء اوقف وقف الغي شيل امسح العرض العروض"),
];
