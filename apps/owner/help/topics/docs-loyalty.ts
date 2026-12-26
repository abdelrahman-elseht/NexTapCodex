// Documents of the loyalty stamp lessons (loyalty.ts).
import type { HelpDoc, Need, Topic, Words } from "../types";
import { fromLesson, lessonDoc } from "./from-lesson";
import { fixStamps, freeItem, groupStamps, loyaltySetup, minimumOrder, removeGuest, stampLimits, stampsOff } from "./loyalty";
import { w } from "./steps";

const PROGRAM: Need = { feature: "loyalty", store: true };
const ON: Need = { ...PROGRAM, setting: "loyalty" };
const doc = (lesson: Topic, { words, need = PROGRAM }: { words: Words; need?: Need }): HelpDoc => lessonDoc(lesson, "loyalty", words, need);

export const loyaltySetupDoc: HelpDoc = {
  id: "loyalty-setup", screen: "loyalty", need: PROGRAM, related: "no-stamp", lesson: loyaltySetup.id,
  title: loyaltySetup.title,
  words: w("loyalty stamps program free item reward setup turn on start", "ولاء اختام برنامج هدية مجانية اعداد تشغيل ابدأ"),
  steps: fromLesson(loyaltySetup, {
    8: { careful: [w("When stamps are on and published, your page asks customers for their WhatsApp number at checkout.", "عندما تعمل الأختام وتنشر، تطلب صفحتك من العميل رقم واتساب عند الطلب.")] },
    10: { tips: [
      w("To fix a customer's stamps, move their card to a new number, or delete it when they ask, type their number on the Customers tab.", "لتصحيح أختام عميل، أو نقل بطاقته إلى رقم جديد، أو حذفها إذا طلب، اكتب رقمه في تبويب «العملاء»."),
      w("A team member can change the program and fix a count if you give them that in People & access. Cashier PINs and removing a card stay yours.", "يمكن لعضو في فريقك تعديل البرنامج وتصحيح الأختام إذا منحته ذلك من «الأشخاص والصلاحيات». الأرقام السرية وحذف البطاقات لك وحدك."),
    ] },
  }),
};

export const loyaltyDocs: HelpDoc[] = [
  doc(freeItem, { words: { en: "free item reward gift prize change name", ar: "هدية مجانية جايزة مشروب تغيير الهدية" } }),
  doc(minimumOrder, { words: { en: "minimum order amount smallest bill stamp", ar: "الحد الادني للطلب اقل فاتورة مبلغ ختم" } }),
  doc(stampLimits, { words: { en: "wait between stamps daily limit cap cashier double stamp abuse cheating", ar: "المدة بين ختمين انتظار حد يومي كاشير ختمين غش" } }),
  doc(groupStamps, { words: { en: "group order friends table stamp each guest", ar: "طلب جماعي اصحاب طاولة ختم لكل واحد" } }),
  doc(fixStamps, { words: { en: "fix wrong stamps correct add remove count card guest", ar: "تصحيح اختام غلط زود نقص عدد كارت عميل زبون" }, need: ON }),
  doc(removeGuest, { words: { en: "remove delete guest card privacy data phone number", ar: "حذف مسح عميل زبون بطاقة كارت بيانات رقم" }, need: { ...PROGRAM, owner: true } }),
  doc(stampsOff, { words: { en: "turn off stop loyalty stamps cancel program", ar: "ايقاف وقف الغاء الولاء الاختام البرنامج" }, need: ON }),
];
